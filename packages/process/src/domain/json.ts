import { decodeBase64, encodeBase64 } from '@ai-swfactory-oss/bytes'
import {
  changesFromJson,
  changesToJson,
  comparePaths,
  type FailedChange,
  type KnownChangeFailure,
  parseChangesJson,
  parseTreeJson,
  treeFromJson,
  treeToJson,
} from '@ai-swfactory-oss/files'
import { err, ok, type Result } from '@ai-swfactory-oss/fp'

import type {
  CheckedInvocation,
  Ending,
  Execution,
  ExecutionJson,
  Invocation,
  InvocationJson,
  Location,
  NotStartedReason,
  OverlayChangeJson,
  ParsedProcessState,
  ProcessEntryJson,
  ProcessStateRefusal,
  ProgramIdentity,
} from '../types'
import { checkLocation } from './location'
import type { OverlayChange } from './overlay'

export const invocationToJson = (invocation: Invocation): InvocationJson => ({
  program: invocation.program,
  args: invocation.args,
  cwd: invocation.cwd,
  env: invocation.env,
  input: treeToJson(invocation.input),
  stdin: encodeBase64(invocation.stdin),
  timeLimitMs: invocation.timeLimitMs,
})

export const invocationFromJson = (json: InvocationJson, location: Location): CheckedInvocation => {
  const checked = checkLocation(location)
  if (checked.kind !== 'location') return checked
  const input = treeFromJson(json.input)
  if (input.kind !== 'tree') return input
  return {
    kind: 'invocation',
    invocation: {
      program: json.program,
      location: checked.location,
      args: json.args,
      cwd: json.cwd,
      env: json.env,
      input: input.tree,
      stdin: decodeBase64(json.stdin),
      timeLimitMs: json.timeLimitMs,
    },
  }
}

export const invocationCall = (json: InvocationJson): string => `${json.program.package}@${json.program.version} ${json.args.join(' ')}`

export const executionToJson = (execution: Execution): ExecutionJson => {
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

export const executionFromJson = (json: ExecutionJson): Execution => {
  if (json.kind === 'not-started') return json
  if (json.kind === 'unread-changes') {
    return {
      kind: 'unread-changes',
      ending: json.ending,
      stdout: decodeBase64(json.stdout),
      stderr: decodeBase64(json.stderr),
      failure: json.failure,
    }
  }
  const changes = json.changes.flatMap((change): OverlayChange[] => (change.kind === 'stat' ? [change] : changesFromJson([change])))
  return { ...json, stdout: decodeBase64(json.stdout), stderr: decodeBase64(json.stderr), changes }
}

export const repeatedInputPath = (json: InvocationJson): string | undefined => {
  const seen = new Set<string>()
  for (const { path } of json.input.entries) {
    if (seen.has(path)) return path
    seen.add(path)
  }
  return undefined
}

export const invocationKey = (json: InvocationJson): string =>
  JSON.stringify([
    json.program.package,
    json.program.version,
    json.args,
    json.cwd,
    Object.entries(json.env).sort(([a], [b]) => comparePaths(a, b)),
    [...json.input.entries].sort((a, b) => comparePaths(a.path, b.path)),
    json.stdin,
    json.timeLimitMs,
  ])

const strings = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return undefined
    out.push(item)
  }
  return out
}

export const isPathPackage = (name: string): boolean => {
  if (name === '') return false
  if (name.includes('\\')) return true
  const segments = name.split('/')
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) return true
  if (segments.length === 1) return false
  const [scope] = segments
  return !(segments.length === 2 && scope !== undefined && scope.length > 1 && scope.startsWith('@'))
}

const programOf = (value: unknown): ProgramIdentity | undefined => {
  if (typeof value !== 'object' || value === null || !('package' in value) || !('version' in value)) return undefined
  const { package: name, version } = value
  if (typeof name !== 'string' || typeof version !== 'string' || isPathPackage(name)) return undefined
  return { package: name, version }
}

const envOf = (value: unknown): Record<string, string> | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const env: Record<string, string> = {}
  for (const [name, text] of Object.entries(value)) {
    if (typeof text !== 'string') return undefined
    env[name] = text
  }
  return env
}

const invocationJsonOf = (value: unknown, entry: number): Result<InvocationJson, ProcessStateRefusal> => {
  if (typeof value !== 'object' || value === null) return err({ kind: 'malformed' })
  if (!('program' in value) || !('args' in value) || !('cwd' in value) || !('env' in value) || !('input' in value)) {
    return err({ kind: 'malformed' })
  }
  if (!('stdin' in value)) return err({ kind: 'missing-field', entry, field: 'stdin' })
  if (!('timeLimitMs' in value)) return err({ kind: 'missing-field', entry, field: 'timeLimitMs' })
  const program = programOf(value.program)
  const args = strings(value.args)
  const env = envOf(value.env)
  const input = parseTreeJson(value.input)
  const { cwd, stdin, timeLimitMs } = value
  if (program === undefined || args === undefined || env === undefined || input === undefined) return err({ kind: 'malformed' })
  if (treeFromJson(input).kind === 'non-empty-directory') return err({ kind: 'malformed' })
  if (typeof cwd !== 'string') return err({ kind: 'malformed' })
  if (typeof stdin !== 'string') return err({ kind: 'malformed' })
  if (typeof timeLimitMs !== 'number') return err({ kind: 'malformed' })
  return ok({ program, args, cwd, env, input, stdin, timeLimitMs })
}

const NOT_STARTED_REASONS: readonly NotStartedReason[] = ['not-found', 'permission-denied', 'unsupported-host', 'other']

const KNOWN_CHANGE_FAILURES: readonly KnownChangeFailure[] = [
  'invalid-path',
  'not-found',
  'not-a-directory',
  'is-a-directory',
  'exists',
  'permission-denied',
  'unsupported',
]

const endingJsonOf = (value: unknown): Ending | undefined => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return undefined
  if (value.kind === 'timed-out') return { kind: 'timed-out' }
  if (value.kind === 'exited' && 'exitCode' in value && typeof value.exitCode === 'number') {
    return { kind: 'exited', exitCode: value.exitCode }
  }
  if (value.kind === 'signalled' && 'signal' in value && typeof value.signal === 'string') {
    return { kind: 'signalled', signal: value.signal }
  }
  return undefined
}

const failedChangeOf = (value: unknown): FailedChange | undefined => {
  if (typeof value !== 'object' || value === null || !('kind' in value) || !('reason' in value)) return undefined
  if (value.kind !== 'failed') return undefined
  const { reason: raw } = value
  if (raw === 'unrecognised') {
    if (!('code' in value) || typeof value.code !== 'string') return undefined
    return { kind: 'failed', reason: 'unrecognised', code: value.code }
  }
  const reason = KNOWN_CHANGE_FAILURES.find(known => known === raw)
  return reason === undefined ? undefined : { kind: 'failed', reason }
}

const overlayChangesJsonOf = (value: unknown): OverlayChangeJson[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const items: readonly unknown[] = value
  const parsed = items.map((item): OverlayChangeJson[] | undefined => {
    if (typeof item !== 'object' || item === null || !('kind' in item) || item.kind !== 'stat') return parseChangesJson([item])
    if (!('path' in item) || !('executable' in item)) return undefined
    const { path, executable } = item
    return typeof path === 'string' && typeof executable === 'boolean' ? [{ kind: 'stat', path, executable }] : undefined
  })
  return parsed.every((entry): entry is OverlayChangeJson[] => entry !== undefined) ? parsed.flat() : undefined
}

const executionJsonOf = (value: unknown): ExecutionJson | undefined => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return undefined
  if (value.kind === 'not-started') {
    if (!('reason' in value) || !('message' in value) || typeof value.message !== 'string') return undefined
    const { reason: raw } = value
    const reason = NOT_STARTED_REASONS.find(known => known === raw)
    return reason === undefined ? undefined : { kind: 'not-started', reason, message: value.message }
  }
  if (value.kind === 'unread-changes') {
    if (!('ending' in value) || !('stdout' in value) || !('stderr' in value) || !('failure' in value)) {
      return undefined
    }
    const ending = endingJsonOf(value.ending)
    const failure = failedChangeOf(value.failure)
    const { stdout, stderr } = value
    if (ending === undefined || failure === undefined || typeof stdout !== 'string' || typeof stderr !== 'string') return undefined
    return { kind: 'unread-changes', ending, stdout, stderr, failure }
  }
  if (!('stdout' in value) || !('stderr' in value) || !('changes' in value)) return undefined
  const { stdout, stderr } = value
  const changes = overlayChangesJsonOf(value.changes)
  const ending = endingJsonOf(value)
  if (typeof stdout !== 'string' || typeof stderr !== 'string' || changes === undefined || ending === undefined) return undefined
  return { ...ending, stdout, stderr, changes }
}

export const parseProcessState = (value: unknown): ParsedProcessState => {
  if (typeof value !== 'object' || value === null || !('entries' in value) || !Array.isArray(value.entries)) {
    return err({ kind: 'malformed' })
  }
  const raws: readonly unknown[] = value.entries
  const entries: ProcessEntryJson[] = []
  for (const [entry, raw] of raws.entries()) {
    if (typeof raw !== 'object' || raw === null || !('invocation' in raw) || !('execution' in raw)) {
      return err({ kind: 'malformed' })
    }
    const invocation = invocationJsonOf(raw.invocation, entry)
    if (!invocation.ok) return invocation
    const execution = executionJsonOf(raw.execution)
    if (execution === undefined) return err({ kind: 'malformed' })
    entries.push({ invocation: invocation.value, execution })
  }
  return ok({ entries })
}
