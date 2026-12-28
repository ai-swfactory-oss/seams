import { type Change, type InvalidPath, normalisePath, type Tree, type TreeEntry } from '@ai-swfactory-oss/files'
import { err, fromThrowing, ok, type Result } from '@ai-swfactory-oss/fp'

import { changesFromUpper, type OverlayChange, type UpperEntry } from '../overlay'
import type {
  Ending,
  Execution,
  ExecutionRefusal,
  Invocation,
  Location,
  NotStarted,
  NotStartedReason,
  Process,
  ProgramIdentity,
} from '../types'
import { endingAfterLimit, type ObservedState } from './ending'

export interface ContainerEngine {
  readonly program: ProgramIdentity
  readonly location: Location
}

export interface ContainerImage {
  readonly image: string
  readonly location: string
}

export interface ContainerProcessData {
  readonly root: string
  readonly engine: ContainerEngine
  readonly images: Readonly<Record<string, ContainerImage>>
  readonly engineStepTimeLimitMs: number
}

export const imageKeyOf = (program: ProgramIdentity): string => `${program.package}@${program.version}`

const NO_INPUT: Tree = { entries: [] }

const decoder = new TextDecoder()

type Ran = { readonly kind: 'ran'; readonly stdout: string; readonly bytes: Uint8Array } | NotStarted | ExecutionRefusal

type Started =
  | { readonly kind: 'started'; readonly ending: Ending; readonly stdout: Uint8Array; readonly stderr: Uint8Array }
  | NotStarted
  | ExecutionRefusal

type HostCheck = { readonly kind: 'linux' } | NotStarted | ExecutionRefusal

interface ContainerState {
  readonly running: boolean
  readonly status: string
  readonly exitCode: number
}

const notStarted = (reason: NotStartedReason, message: string): NotStarted => ({ kind: 'not-started', reason, message })

interface NotRead {
  readonly kind: 'not-read'
}

const NOT_READ: NotRead = { kind: 'not-read' }

const notRead = (): NotRead => NOT_READ

const parseClientOs = (client: unknown): Result<string, NotRead> => {
  if (typeof client !== 'object' || client === null) return err(NOT_READ)
  const fields: readonly (readonly [string, unknown])[] = Object.entries(client)
  const os = fields.find(([key]) => key.toLowerCase() === 'os')?.[1]
  if (typeof os !== 'string') return err(NOT_READ)
  return ok(os.toLowerCase())
}

const parseState = (state: unknown): Result<ContainerState, NotRead> => {
  if (typeof state !== 'object' || state === null) return err(NOT_READ)
  if (!('Running' in state) || !('Status' in state) || !('ExitCode' in state)) return err(NOT_READ)
  const { Running: running, Status: status, ExitCode: exitCode } = state
  if (typeof running !== 'boolean' || typeof status !== 'string' || typeof exitCode !== 'number') return err(NOT_READ)
  return ok({ running, status, exitCode })
}

const clientOsOf = (text: string): string | undefined => {
  const read = fromThrowing((): Result<string, NotRead> => parseClientOs(JSON.parse(text)), notRead)
  if (!read.ok) return undefined
  if (!read.value.ok) return undefined
  return read.value.value
}

const stateOf = (text: string): ContainerState | undefined => {
  const read = fromThrowing((): Result<ContainerState, NotRead> => parseState(JSON.parse(text)), notRead)
  if (!read.ok) return undefined
  if (!read.value.ok) return undefined
  return read.value.value
}

const observedOf = (state: ContainerState | undefined): ObservedState => {
  if (state === undefined) return { kind: 'running' }
  return !state.running && state.status === 'exited' ? { kind: 'exited', exitCode: state.exitCode } : { kind: 'running' }
}

const endingFields = (execution: Execution): Started => {
  switch (execution.kind) {
    case 'not-started':
      return execution
    case 'unknown-invocation':
      return execution
    case 'repeated-input-path':
      return execution
    case 'unread-changes':
      return failureOf(execution, 'start')
    case 'exited':
      return {
        kind: 'started',
        ending: { kind: 'exited', exitCode: execution.exitCode },
        stdout: execution.stdout,
        stderr: execution.stderr,
      }
    case 'timed-out':
      return { kind: 'started', ending: { kind: 'timed-out' }, stdout: execution.stdout, stderr: execution.stderr }
    case 'signalled':
      return {
        kind: 'started',
        ending: { kind: 'signalled', signal: execution.signal },
        stdout: execution.stdout,
        stderr: execution.stderr,
      }
  }
}

const parentsOf = (path: string): string[] => {
  const segments = path.split('/')
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'))
}

const withParents = (paths: Iterable<string>): Set<string> => new Set([...paths].flatMap(path => [path, ...parentsOf(path)]))

type UnderRoot = { readonly kind: 'outside' } | { readonly kind: 'inside'; readonly path: string } | InvalidPath

const underRoot = (root: string, path: string): UnderRoot => {
  const prefix = `${root}/`
  if (!path.startsWith(prefix)) return { kind: 'outside' }
  const normalised = normalisePath(path.slice(prefix.length))
  return normalised.ok ? { kind: 'inside', path: normalised.value } : normalised.error
}

interface DiffLine {
  readonly mark: string
  readonly path: string
}

const diffOf = (root: string, text: string): Result<DiffLine[], InvalidPath> => {
  const lines: DiffLine[] = []
  for (const line of text.split('\n')) {
    const mark = line.slice(0, 1)
    if (line.slice(1, 2) === ' ' && ['A', 'C', 'D'].includes(mark)) {
      const placed = underRoot(root, line.slice(2).trim())
      switch (placed.kind) {
        case 'outside':
          break
        case 'invalid-path':
          return err(placed)
        case 'inside':
          if (placed.path !== '') lines.push({ mark, path: placed.path })
          break
      }
    }
  }
  return ok(lines)
}

const finalTreeOf = (
  unpackTar: (bytes: Uint8Array) => { readonly kind: 'tree'; readonly tree: Tree } | { readonly kind: 'malformed' },
  bytes: Uint8Array,
): ReadonlyMap<string, TreeEntry> | undefined => {
  const unpacked = unpackTar(bytes)
  if (unpacked.kind !== 'tree') return undefined
  return new Map(
    unpacked.tree.entries.flatMap(entry => {
      const path = entry.path.split('/').slice(1).join('/')
      return path === '' ? [] : [[path, { ...entry, path }] as const]
    }),
  )
}

const upperEntryOf = (path: string, entry: TreeEntry | undefined, present: ReadonlySet<string>): UpperEntry | undefined => {
  if (entry === undefined) return present.has(path) ? { path, kind: 'directory', opaque: false } : undefined
  switch (entry.kind) {
    case 'file':
      return { path, kind: 'file', content: entry.content, executable: entry.executable }
    case 'symlink':
      return { path, kind: 'symlink', target: entry.target }
    case 'directory':
      return { path, kind: 'directory', opaque: false }
    case 'pipe':
      return undefined
  }
}

const upperOf = (diff: readonly DiffLine[], final: ReadonlyMap<string, TreeEntry>, input: Tree): UpperEntry[] => {
  const present = withParents(final.keys())
  const upper = new Map<string, UpperEntry>()
  for (const path of withParents(input.entries.map(entry => entry.path))) {
    if (!present.has(path)) upper.set(path, { path, kind: 'whiteout' })
  }
  for (const { mark, path } of diff) {
    const entry = mark === 'D' ? { path, kind: 'whiteout' as const } : upperEntryOf(path, final.get(path), present)
    if (entry !== undefined) upper.set(path, entry)
  }
  return [...upper.values()]
}

const changeOf = (change: OverlayChange, upper: readonly UpperEntry[]): Change[] => {
  if (change.kind !== 'stat') return [change]
  const entry = upper.find(candidate => candidate.path === change.path)
  return entry?.kind === 'file' ? [{ kind: 'write', path: entry.path, content: entry.content, executable: change.executable }] : []
}

const inputTarOf = (packTar: (tree: Tree) => Uint8Array, root: string, input: Tree): Uint8Array =>
  packTar({
    entries: [{ path: root, kind: 'directory' }, ...input.entries.map(entry => ({ ...entry, path: `${root}/${entry.path}` }))],
  })

const engineFailure = (stderr: Uint8Array, step: string): NotStarted => {
  const detail = decoder.decode(stderr).trim()
  return notStarted('other', `the container engine's ${step} did not succeed${detail === '' ? '' : `: ${detail}`}`)
}

const failureOf = (execution: Execution, step: string): NotStarted | ExecutionRefusal => {
  switch (execution.kind) {
    case 'not-started':
      return execution
    case 'unknown-invocation':
      return execution
    case 'repeated-input-path':
      return execution
    case 'unread-changes':
      return engineFailure(execution.stderr, step)
    case 'exited':
      return engineFailure(execution.stderr, step)
    case 'timed-out':
      return engineFailure(execution.stderr, step)
    case 'signalled':
      return engineFailure(execution.stderr, step)
  }
}

const afterRemoval = (removed: Execution, outcome: Execution): Execution => {
  switch (removed.kind) {
    case 'unknown-invocation':
      return removed
    case 'repeated-input-path':
      return removed
    case 'not-started':
      return outcome
    case 'unread-changes':
      return outcome
    case 'exited':
      return outcome
    case 'timed-out':
      return outcome
    case 'signalled':
      return outcome
  }
}

const relativeRootOf = (root: string): Result<string, NotStarted> => {
  const refused = err(notStarted('other', `the container root is not an absolute directory below /: ${root}`))
  if (!root.startsWith('/')) return refused
  const normalised = normalisePath(root.slice(1))
  return normalised.ok && normalised.value !== '' ? ok(normalised.value) : refused
}

export const createContainerProcess = (
  data: ContainerProcessData,
  ports: { readonly process: Process },
  tar: {
    readonly packTar: (tree: Tree) => Uint8Array
    readonly unpackTar: (bytes: Uint8Array) => { readonly kind: 'tree'; readonly tree: Tree } | { readonly kind: 'malformed' }
  },
): Result<Process, NotStarted> => {
  const checkedRoot = relativeRootOf(data.root)
  if (!checkedRoot.ok) return checkedRoot
  const relativeRoot = checkedRoot.value
  const root = `/${relativeRoot}`

  const engineStep = (stdin: Uint8Array): Pick<Invocation, 'env' | 'stdin' | 'timeLimitMs'> => ({
    env: {},
    stdin,
    timeLimitMs: data.engineStepTimeLimitMs,
  })

  const engine = (args: readonly string[], extra: Pick<Invocation, 'env' | 'stdin' | 'timeLimitMs'>): Promise<Execution> =>
    ports.process.execute({
      program: data.engine.program,
      location: data.engine.location,
      args,
      cwd: '',
      input: NO_INPUT,
      ...extra,
    })

  const ran = async (step: string, args: readonly string[], extra: Pick<Invocation, 'env' | 'stdin' | 'timeLimitMs'>): Promise<Ran> => {
    const execution = await engine(args, extra)
    if (execution.kind !== 'exited' || execution.exitCode !== 0) return failureOf(execution, step)
    return { kind: 'ran', stdout: decoder.decode(execution.stdout), bytes: execution.stdout }
  }

  let clientOs: Promise<Ran> | undefined
  const hostCheck = async (): Promise<HostCheck> => {
    clientOs ??= ran('version', ['version', '--format', '{{json .Client}}'], engineStep(new Uint8Array()))
    const version = await clientOs
    if (version.kind !== 'ran') return version
    const os = clientOsOf(version.stdout)
    if (os === undefined) return notStarted('other', 'the container engine did not report its client OS')
    return os === 'linux'
      ? { kind: 'linux' }
      : notStarted('unsupported-host', `the container adapter runs on linux only, and the engine client runs on ${os}`)
  }

  const runIn = async (id: string, invocation: Invocation): Promise<Execution> => {
    const copied = await ran('copy in', ['cp', '-', `${id}:/`], engineStep(inputTarOf(tar.packTar, relativeRoot, invocation.input)))
    if (copied.kind !== 'ran') return copied
    const started = endingFields(
      await engine(['start', '-a', ...(invocation.stdin.length === 0 ? [] : ['-i']), id], {
        env: {},
        stdin: invocation.stdin,
        timeLimitMs: invocation.timeLimitMs,
      }),
    )
    if (started.kind !== 'started') return started
    const inspected = await ran('inspect', ['inspect', '--format', '{{json .State}}', id], engineStep(new Uint8Array()))
    if (inspected.kind === 'unknown-invocation' || inspected.kind === 'repeated-input-path') return inspected
    const ending = endingAfterLimit(started.ending, observedOf(inspected.kind === 'ran' ? stateOf(inspected.stdout) : undefined))
    const diffed = await ran('diff', ['diff', id], engineStep(new Uint8Array()))
    if (diffed.kind !== 'ran') return diffed
    const diff = diffOf(root, diffed.stdout)
    if (!diff.ok) return notStarted('other', `the container engine's diff names a path that is not normal: ${diff.error.path}`)
    const copiedOut = await ran('copy out', ['cp', `${id}:${root}`, '-'], engineStep(new Uint8Array()))
    if (copiedOut.kind !== 'ran') return copiedOut
    const final = finalTreeOf(tar.unpackTar, copiedOut.bytes)
    if (final === undefined) return notStarted('other', `the container engine's copy out of ${root} is not a tar`)
    const upper = upperOf(diff.value, final, invocation.input)
    const changes = changesFromUpper(upper, invocation.input).flatMap(change => changeOf(change, upper))
    return { ...ending, stdout: started.stdout, stderr: started.stderr, changes }
  }

  const container: Process = {
    execute: async invocation => {
      const host = await hostCheck()
      if (host.kind !== 'linux') return host
      const mapped = data.images[imageKeyOf(invocation.program)]
      if (mapped === undefined) return notStarted('not-found', `no image is mapped for ${imageKeyOf(invocation.program)}`)
      const names = Object.keys(invocation.env).sort()
      const workdir = invocation.cwd === '' ? root : `${root}/${invocation.cwd}`
      const created = await ran(
        'create',
        [
          'create',
          ...(invocation.stdin.length === 0 ? [] : ['-i']),
          '-w',
          workdir,
          ...names.flatMap(name => ['-e', name]),
          mapped.image,
          mapped.location,
          ...invocation.args,
        ],
        { env: invocation.env, stdin: new Uint8Array(), timeLimitMs: data.engineStepTimeLimitMs },
      )
      if (created.kind !== 'ran') return created
      const id = created.stdout.trim()
      const outcome = await runIn(id, invocation)
      const removed = await engine(['rm', '-f', id], engineStep(new Uint8Array()))
      return afterRemoval(removed, outcome)
    },
  }
  return ok(container)
}
