import { decodeBase64, encodeBase64 } from '@ai-swfactory-oss/bytes'
import type { FailedChange, InvalidContent, KnownChangeFailure, TreeJson } from '@ai-swfactory-oss/files'
import { changesFromJson, changesToJson, parseChangesJson, parseTreeJson, treeFromJson, treeToJson } from '@ai-swfactory-oss/files/generate'
import { all, type Err, err, map, mapErr, ok, type Result } from '@ai-swfactory-oss/fp'

import type { OverlayChange } from './overlay'
import type {
  AttachedEnding,
  AttachedEntryJson,
  AttachedInvocation,
  AttachedInvocationJson,
  AttachedRunJson,
  Ending,
  ExecutionContentRefusal,
  ExecutionJson,
  InvalidOutput,
  InvalidProcessState,
  Invocation,
  InvocationJson,
  MissingField,
  NotStarted,
  NotStartedReason,
  OverlayChangeJson,
  PathProgramIdentity,
  ProcessEntryJson,
  ProcessState,
  ProcessStateError,
  ProgramIdentity,
  RecordedExecution,
  Streams,
} from './types'

export const invocationToJson = (invocation: Invocation): InvocationJson => ({
  program: invocation.program,
  args: invocation.args,
  cwd: invocation.cwd,
  env: invocation.env,
  input: treeToJson(invocation.input),
  stdin: encodeBase64(invocation.stdin),
  timeLimitMs: invocation.timeLimitMs,
})

export const attachedInvocationToJson = (invocation: AttachedInvocation): AttachedInvocationJson => ({
  program: invocation.program,
  args: invocation.args,
  cwd: invocation.cwd,
  env: invocation.env,
})

export const executionToJson = (execution: RecordedExecution): ExecutionJson => {
  if (execution.kind === 'not-started') return execution
  if (execution.kind === 'unread-changes') {
    return {
      kind: 'unread-changes',
      ending: execution.ending,
      stdout: encodeBase64(execution.stdout),
      stderr: encodeBase64(execution.stderr),
      failure: execution.failure,
    }
  }
  return {
    ...execution,
    stdout: encodeBase64(execution.stdout),
    stderr: encodeBase64(execution.stderr),
    changes: execution.changes.flatMap((change): OverlayChangeJson[] => (change.kind === 'stat' ? [change] : changesToJson([change]))),
  }
}

const outputFromJson = (text: string, stream: InvalidOutput['stream']): Result<Uint8Array, InvalidOutput> =>
  mapErr((): InvalidOutput => ({ kind: 'invalid-output', stream }))(decodeBase64(text))

const overlayChangesFromJson = (json: readonly OverlayChangeJson[]): Result<OverlayChange[], InvalidContent> =>
  map((lists: OverlayChange[][]): OverlayChange[] => lists.flat())(
    all(json.map((change): Result<OverlayChange[], InvalidContent> => (change.kind === 'stat' ? ok([change]) : changesFromJson([change])))),
  )

export const executionFromJson = (json: ExecutionJson): Result<RecordedExecution, ExecutionContentRefusal> => {
  if (json.kind === 'not-started') return ok(json)
  const stdout = outputFromJson(json.stdout, 'stdout')
  if (!stdout.ok) return stdout
  const stderr = outputFromJson(json.stderr, 'stderr')
  if (!stderr.ok) return stderr
  if (json.kind === 'unread-changes') {
    return ok({ kind: 'unread-changes', ending: json.ending, stdout: stdout.value, stderr: stderr.value, failure: json.failure })
  }
  const changes = overlayChangesFromJson(json.changes)
  if (!changes.ok) return changes
  return ok({ ...json, stdout: stdout.value, stderr: stderr.value, changes: changes.value })
}

export type AttachedRun = { readonly kind: 'ran'; readonly ending: AttachedEnding; readonly output: Streams } | NotStarted

export const attachedRunFromJson = (json: AttachedRunJson): Result<AttachedRun, InvalidOutput> => {
  if (json.kind === 'not-started') return ok(json)
  const { stdout: stdoutText, stderr: stderrText, ...ending } = json
  const stdout = outputFromJson(stdoutText, 'stdout')
  if (!stdout.ok) return stdout
  const stderr = outputFromJson(stderrText, 'stderr')
  if (!stderr.ok) return stderr
  return ok({ kind: 'ran', ending, output: { stdout: stdout.value, stderr: stderr.value } })
}

export type RepeatedPath = { readonly kind: 'repeated'; readonly path: string } | { readonly kind: 'none' }

export const repeatedInputPath = (json: InvocationJson): RepeatedPath => {
  const seen = new Set<string>()
  for (const { path } of json.input.entries) {
    if (seen.has(path)) return { kind: 'repeated', path }
    seen.add(path)
  }
  return { kind: 'none' }
}

const isPathPackage = (name: string): boolean => {
  if (name === '') return false
  if (name.includes('\\')) return true
  const segments = name.split('/')
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) return true
  if (segments.length === 1) return false
  const [scope] = segments
  return !(segments.length === 2 && scope !== undefined && scope.length > 1 && scope.startsWith('@'))
}

const pathProgramIdentity = (program: ProgramIdentity, at: string): PathProgramIdentity => ({
  kind: 'path-program-identity',
  at,
  program,
})

export const pathProgramOf = (program: ProgramIdentity, at: string): Result<ProgramIdentity, PathProgramIdentity> =>
  isPathPackage(program.package) ? err(pathProgramIdentity(program, at)) : ok(program)

export const isConsistentInput = (input: TreeJson): boolean => {
  const tree = treeFromJson(input)
  return tree.ok || tree.error.kind === 'duplicate-path'
}

const invalid = (at: string): Err<InvalidProcessState> => err({ kind: 'invalid-process-state', at })

const missing = (entry: number, field: MissingField['field']): Err<MissingField> => err({ kind: 'missing-field', entry, field })

const stringsOf = (value: unknown, at: string): Result<string[], InvalidProcessState> =>
  Array.isArray(value) ? all(value.map((item: unknown) => (typeof item === 'string' ? ok(item) : invalid(at)))) : invalid(at)

const textOf = (value: unknown, at: string): Result<string, InvalidProcessState> => (typeof value === 'string' ? ok(value) : invalid(at))

const programOf = (value: unknown, at: string): Result<ProgramIdentity, ProcessStateError> => {
  if (typeof value !== 'object' || value === null || !('package' in value) || !('version' in value)) return invalid(at)
  const { package: name, version } = value
  if (typeof name !== 'string' || typeof version !== 'string') return invalid(at)
  return pathProgramOf({ package: name, version }, at)
}

const envOf = (value: unknown, at: string): Result<Record<string, string>, InvalidProcessState> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid(at)
  const env: Record<string, string> = {}
  for (const [name, text] of Object.entries(value)) {
    if (typeof text !== 'string') return invalid(at)
    env[name] = text
  }
  return ok(env)
}

const inputOf = (value: unknown, at: string): Result<InvocationJson['input'], InvalidProcessState> => {
  const parsed = parseTreeJson(value)
  return parsed.ok && isConsistentInput(parsed.value) ? ok(parsed.value) : invalid(at)
}

const outputOf = (value: unknown, at: string): Result<string, InvalidProcessState> =>
  typeof value === 'string' && decodeBase64(value).ok ? ok(value) : invalid(at)

const stdinOf = (value: unknown, at: string): Result<string, InvalidProcessState> => outputOf(value, at)

const timeLimitOf = (value: unknown, at: string): Result<number, InvalidProcessState> =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? ok(value) : invalid(at)

const attachedInvocationJsonOf = (value: unknown, at: string): Result<AttachedInvocationJson, ProcessStateError> => {
  if (typeof value !== 'object' || value === null) return invalid(at)
  const program = programOf('program' in value ? value.program : null, `${at}.program`)
  if (!program.ok) return program
  const args = stringsOf('args' in value ? value.args : null, `${at}.args`)
  if (!args.ok) return args
  const cwd = textOf('cwd' in value ? value.cwd : null, `${at}.cwd`)
  if (!cwd.ok) return cwd
  const env = envOf('env' in value ? value.env : null, `${at}.env`)
  if (!env.ok) return env
  return ok({ program: program.value, args: args.value, cwd: cwd.value, env: env.value })
}

const invocationJsonOf = (value: unknown, at: string, entry: number): Result<InvocationJson, ProcessStateError> => {
  if (typeof value !== 'object' || value === null) return invalid(at)
  const attached = attachedInvocationJsonOf(value, at)
  if (!attached.ok) return attached
  const input = inputOf('input' in value ? value.input : null, `${at}.input`)
  if (!input.ok) return input
  if (!('stdin' in value)) return missing(entry, 'stdin')
  if (!('timeLimitMs' in value)) return missing(entry, 'timeLimitMs')
  const stdin = stdinOf(value.stdin, `${at}.stdin`)
  if (!stdin.ok) return stdin
  const timeLimitMs = timeLimitOf(value.timeLimitMs, `${at}.timeLimitMs`)
  if (!timeLimitMs.ok) return timeLimitMs
  return ok({ ...attached.value, input: input.value, stdin: stdin.value, timeLimitMs: timeLimitMs.value })
}

const NOT_STARTED_REASONS: readonly NotStartedReason[] = ['not-found', 'permission-denied', 'unsupported-host', 'other']

const reasonOf = (value: unknown, at: string): Result<NotStartedReason, InvalidProcessState> => {
  const reason = NOT_STARTED_REASONS.find(known => known === value)
  return reason === undefined ? invalid(at) : ok(reason)
}

const endingOf = (value: unknown, at: string): Result<Ending, InvalidProcessState> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return invalid(at)
  if (value.kind === 'timed-out') return ok({ kind: 'timed-out' })
  if (value.kind === 'exited' && 'exitCode' in value && typeof value.exitCode === 'number') {
    return ok({ kind: 'exited', exitCode: value.exitCode })
  }
  if (value.kind === 'signalled' && 'signal' in value && typeof value.signal === 'string') {
    return ok({ kind: 'signalled', signal: value.signal })
  }
  return invalid(at)
}

const KNOWN_CHANGE_FAILURES: readonly KnownChangeFailure[] = [
  'invalid-path',
  'not-found',
  'not-a-directory',
  'is-a-directory',
  'exists',
  'permission-denied',
  'unsupported',
]

const failureOf = (value: unknown, at: string): Result<FailedChange, InvalidProcessState> => {
  if (typeof value !== 'object' || value === null || !('kind' in value) || !('reason' in value)) return invalid(at)
  if (value.kind !== 'failed') return invalid(at)
  const { reason: raw } = value
  if (raw === 'unrecognised') {
    if (!('code' in value) || typeof value.code !== 'string') return invalid(at)
    return ok({ kind: 'failed', reason: 'unrecognised', code: value.code })
  }
  const reason = KNOWN_CHANGE_FAILURES.find(known => known === raw)
  return reason === undefined ? invalid(at) : ok({ kind: 'failed', reason })
}

const changesOf = (value: unknown, at: string): Result<OverlayChangeJson[], InvalidProcessState> => {
  if (!Array.isArray(value)) return invalid(at)
  return map((lists: OverlayChangeJson[][]): OverlayChangeJson[] => lists.flat())(
    all(
      value.map((item: unknown): Result<OverlayChangeJson[], InvalidProcessState> => {
        if (typeof item !== 'object' || item === null || !('kind' in item) || item.kind !== 'stat') {
          const parsed = parseChangesJson([item])
          if (!parsed.ok) return invalid(at)
          return changesFromJson(parsed.value).ok ? ok(parsed.value) : invalid(at)
        }
        if (!('path' in item) || !('executable' in item)) return invalid(at)
        const { path, executable } = item
        return typeof path === 'string' && typeof executable === 'boolean' ? ok([{ kind: 'stat', path, executable }]) : invalid(at)
      }),
    ),
  )
}

const notStartedOf = (value: object, at: string): Result<NotStarted, InvalidProcessState> => {
  const reason = reasonOf('reason' in value ? value.reason : null, `${at}.reason`)
  if (!reason.ok) return reason
  const message = textOf('message' in value ? value.message : null, `${at}.message`)
  if (!message.ok) return message
  return ok({ kind: 'not-started', reason: reason.value, message: message.value })
}

const executionJsonOf = (value: unknown, at: string): Result<ExecutionJson, InvalidProcessState> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return invalid(at)
  if (value.kind === 'not-started') return notStartedOf(value, at)
  if (value.kind === 'unread-changes') {
    const ending = endingOf('ending' in value ? value.ending : null, `${at}.ending`)
    if (!ending.ok) return ending
    const stdout = outputOf('stdout' in value ? value.stdout : null, `${at}.stdout`)
    if (!stdout.ok) return stdout
    const stderr = outputOf('stderr' in value ? value.stderr : null, `${at}.stderr`)
    if (!stderr.ok) return stderr
    const failure = failureOf('failure' in value ? value.failure : null, `${at}.failure`)
    if (!failure.ok) return failure
    return ok({ kind: 'unread-changes', ending: ending.value, stdout: stdout.value, stderr: stderr.value, failure: failure.value })
  }
  const stdout = outputOf('stdout' in value ? value.stdout : null, `${at}.stdout`)
  if (!stdout.ok) return stdout
  const stderr = outputOf('stderr' in value ? value.stderr : null, `${at}.stderr`)
  if (!stderr.ok) return stderr
  const changes = changesOf('changes' in value ? value.changes : null, `${at}.changes`)
  if (!changes.ok) return changes
  const output = { stdout: stdout.value, stderr: stderr.value, changes: changes.value }
  return map((ending: Ending): ExecutionJson => ({ ...ending, ...output }))(endingOf(value, at))
}

const attachedRunJsonOf = (value: unknown, at: string): Result<AttachedRunJson, InvalidProcessState> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return invalid(at)
  if (value.kind === 'not-started') return notStartedOf(value, at)
  const stdout = outputOf('stdout' in value ? value.stdout : null, `${at}.stdout`)
  if (!stdout.ok) return stdout
  const stderr = outputOf('stderr' in value ? value.stderr : null, `${at}.stderr`)
  if (!stderr.ok) return stderr
  const parsed = endingOf(value, at)
  if (!parsed.ok) return parsed
  const { value: ending } = parsed
  if (ending.kind === 'timed-out') return invalid(at)
  return ok({ ...ending, stdout: stdout.value, stderr: stderr.value })
}

const attachedEntryOf = (rawInvocation: unknown, rawRun: unknown, at: string): Result<AttachedEntryJson, ProcessStateError> => {
  const invocation = attachedInvocationJsonOf(rawInvocation, `${at}.invocation`)
  if (!invocation.ok) return invocation
  return map((attached: AttachedRunJson): AttachedEntryJson => ({ invocation: invocation.value, attached }))(
    attachedRunJsonOf(rawRun, `${at}.attached`),
  )
}

type EntryJson = ProcessState['entries'][number]

const entryOf = (value: unknown, at: string, entry: number): Result<EntryJson, ProcessStateError> => {
  if (typeof value !== 'object' || value === null || !('invocation' in value)) return invalid(at)
  if ('attached' in value) return 'execution' in value ? invalid(at) : attachedEntryOf(value.invocation, value.attached, at)
  if (!('execution' in value)) return invalid(at)
  const invocation = invocationJsonOf(value.invocation, `${at}.invocation`, entry)
  if (!invocation.ok) return invocation
  return map((execution: ExecutionJson): ProcessEntryJson => ({ invocation: invocation.value, execution }))(
    executionJsonOf(value.execution, `${at}.execution`),
  )
}

export const parseProcessState = (value: unknown): Result<ProcessState, ProcessStateError> => {
  if (typeof value !== 'object' || value === null) return invalid('')
  if (!('entries' in value) || !Array.isArray(value.entries)) return invalid('entries')
  return map((entries: EntryJson[]): ProcessState => ({ entries }))(
    all(value.entries.map((raw: unknown, index: number) => entryOf(raw, `entries[${index.toString(10)}]`, index))),
  )
}
