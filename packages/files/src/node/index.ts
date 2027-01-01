import { close as closeFd, constants, fstat, open as openFd, type Stats } from 'node:fs'
import {
  chmod,
  type FileHandle,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { Socket } from 'node:net'
import { join } from 'node:path'
import { createInterface, type Interface } from 'node:readline'

import { APPLIED, applyInOrder, type StepOutcome } from '../domain/apply'
import { changedPath } from '../domain/path'
import { NO_LINES } from '../domain/pipe-readers'
import { type SelectedRoot, selectionMatcher } from '../domain/selection'
import { isWithin } from '../domain/within'
import { joinPath, listedTree, parentsOf } from '../paths'
import { err, fromThrowing, ok, type Result } from '../result'
import type { Change, FailedChange, Files, KnownChangeFailure, PipeLine, Selection, Snapshot, TreeEntry, WriteLineOutcome } from '../types'

export interface NodeFilesOptions {
  readonly root: string
}

const ERRNO_CODES = ['ENOENT', 'ENOTDIR', 'EISDIR', 'EEXIST', 'ENOTEMPTY', 'EACCES', 'EPERM', 'ENXIO'] as const

type ErrnoCode = (typeof ERRNO_CODES)[number]

type Unrecognised = Extract<FailedChange, { readonly reason: 'unrecognised' }>

const failed = (reason: KnownChangeFailure): FailedChange => ({ kind: 'failed', reason })

const unrecognised = (code: string): Unrecognised => ({ kind: 'failed', reason: 'unrecognised', code })

const KNOWN: Readonly<Record<ErrnoCode, FailedChange>> = {
  ENOENT: failed('not-found'),
  ENOTDIR: failed('not-a-directory'),
  EISDIR: failed('is-a-directory'),
  EEXIST: failed('exists'),
  ENOTEMPTY: failed('exists'),
  EACCES: failed('permission-denied'),
  EPERM: failed('permission-denied'),
  ENXIO: unrecognised('ENXIO'),
}

const isErrnoCode = (code: string): code is ErrnoCode => ERRNO_CODES.some(known => known === code)

const errnoOf = (caught: unknown): Result<ErrnoCode, Unrecognised> => {
  if (typeof caught !== 'object' || caught === null) return err(unrecognised(typeof caught))
  const code: unknown = 'code' in caught ? caught.code : 'name' in caught ? caught.name : 'object'
  if (typeof code !== 'string') return err(unrecognised(typeof code))
  return isErrnoCode(code) ? ok(code) : err(unrecognised(code))
}

type Thrown = { readonly kind: 'errno'; readonly code: ErrnoCode } | { readonly kind: 'unrecognised'; readonly code: string }

const thrownOfErrno = (errno: Result<ErrnoCode, Unrecognised>): Thrown =>
  errno.ok ? { kind: 'errno', code: errno.value } : { kind: 'unrecognised', code: errno.error.code }

const thrownOf = (caught: unknown): Thrown => thrownOfErrno(errnoOf(caught))

const failureOfThrown = (thrown: Thrown): FailedChange => (thrown.kind === 'errno' ? KNOWN[thrown.code] : unrecognised(thrown.code))

const failureOfErrno = (errno: Result<ErrnoCode, Unrecognised>): FailedChange => failureOfThrown(thrownOfErrno(errno))

interface ChangeFailed {
  readonly kind: 'change-failed'
  readonly failure: FailedChange
}

const changeFailed = (failure: FailedChange): ChangeFailed => ({ kind: 'change-failed', failure })

type Attempt<T> = Result<T, ChangeFailed>

const held = <T>(value: T): Attempt<T> => ok(value)

const refused = (caught: unknown): Attempt<never> => err(changeFailed(failureOfErrno(errnoOf(caught))))

const applied = (): StepOutcome => APPLIED

const failedBy = (caught: unknown): FailedChange => failureOfErrno(errnoOf(caught))

const inOrder = async (calls: readonly (() => Promise<StepOutcome>)[]): Promise<StepOutcome> => {
  for (const call of calls) {
    const outcome = await call()
    if (outcome.kind === 'failed') return outcome
  }
  return APPLIED
}

const UNCHANGED = (): Promise<StepOutcome> => Promise.resolve(APPLIED)

interface Seen {
  readonly directory: boolean
  readonly symlink: boolean
  readonly file: boolean
  readonly pipe: boolean
  readonly executable: boolean
  readonly links: number
}

type Found = { readonly kind: 'absent' } | { readonly kind: 'found'; readonly seen: Seen } | FailedChange

type Parents = { readonly kind: 'ready' } | FailedChange

type Walked = { readonly kind: 'walked' } | FailedChange

type Unopened = { readonly kind: 'none' } | { readonly kind: 'no-reader' } | FailedChange

type PipeProbe = { readonly kind: 'pipe'; readonly handle: FileHandle } | Unopened

type ReaderProbe = { readonly kind: 'pipe'; readonly fd: number } | Unopened

type SocketMade = { readonly kind: 'socket'; readonly input: Socket } | FailedChange

interface ReadingLines {
  readonly kind: 'opened'
  readonly input: Socket
  readonly lines: Interface
  readonly iterator: AsyncIterator<string>
}

type OpenedLines = ReadingLines | { readonly kind: 'unopened'; readonly failures: readonly [FailedChange, ...FailedChange[]] }

type Closed = { readonly kind: 'closed' } | FailedChange

interface LineSource {
  readonly next: () => Promise<IteratorResult<PipeLine>>
  readonly end: () => Promise<IteratorResult<PipeLine>>
}

const ABSENT: Found = { kind: 'absent' }

const READY: Parents = { kind: 'ready' }

const WALKED: Walked = { kind: 'walked' }

const NO_PIPE: Unopened = { kind: 'none' }

const NO_READER_PROBE: Unopened = { kind: 'no-reader' }

const NOT_THERE: readonly KnownChangeFailure[] = ['not-found', 'not-a-directory', 'is-a-directory']

const ENDED: IteratorResult<PipeLine> = { done: true, value: undefined }

const NO_SOURCE: LineSource = { next: () => Promise.resolve(ENDED), end: () => Promise.resolve(ENDED) }

const CLOSED: Closed = { kind: 'closed' }

const EXECUTABLE = 0o755
const REGULAR = 0o644

const READ_FLAGS = constants.O_RDWR | constants.O_NONBLOCK
const WRITE_FLAGS = constants.O_WRONLY | constants.O_NONBLOCK

const NOT_A_PIPE: WriteLineOutcome = { kind: 'failed', reason: 'not-a-pipe' }
const NO_READER: WriteLineOutcome = { kind: 'no-reader' }
const WRITTEN: WriteLineOutcome = { kind: 'written' }

const isExecutable = (stats: Stats): boolean => (stats.mode & 0o100) !== 0

const seenOf = (stats: Stats): Attempt<Seen> => {
  const seen = fromThrowing(
    (): Seen => ({
      directory: stats.isDirectory(),
      symlink: stats.isSymbolicLink(),
      file: stats.isFile(),
      pipe: stats.isFIFO(),
      executable: isExecutable(stats),
      links: stats.nlink,
    }),
    thrownOf,
  )
  if (!seen.ok) return err(changeFailed(failureOfThrown(seen.error)))
  return seen
}

const isDirectory = (found: Found): boolean => found.kind === 'found' && found.seen.directory

const probeOfFailure = (failure: FailedChange): Unopened => {
  if (failure.reason === 'unrecognised') return failure.code === 'ENXIO' ? NO_READER_PROBE : failure
  return NOT_THERE.includes(failure.reason) ? NO_PIPE : failure
}

const closedWith = (handle: FileHandle, probe: PipeProbe): Promise<PipeProbe> =>
  Promise.resolve(handle)
    .then(file => file.close())
    .then((): PipeProbe => probe, failedBy)

const probePipe = async (absolute: string, flags: number): Promise<PipeProbe> => {
  const opened = await Promise.resolve(absolute)
    .then(path => open(path, flags))
    .then(held, refused)
  if (!opened.ok) return probeOfFailure(opened.error.failure)
  const handle = opened.value
  const stats = await Promise.resolve(handle)
    .then(file => file.stat())
    .then(held, refused)
  if (!stats.ok) return closedWith(handle, stats.error.failure)
  const seen = seenOf(stats.value)
  if (!seen.ok) return closedWith(handle, seen.error.failure)
  if (seen.value.pipe) return { kind: 'pipe', handle }
  return closedWith(handle, NO_PIPE)
}

const closeUnread = (fd: number, probe: Unopened, resolve: (probe: Unopened) => void): void => {
  const closing = fromThrowing(() => {
    closeFd(fd, closed => {
      resolve(closed === null ? probe : failureOfErrno(errnoOf(closed)))
    })
  }, thrownOf)
  if (!closing.ok) resolve(failureOfThrown(closing.error))
}

const statOpened = (fd: number, resolve: (probe: ReaderProbe) => void): void => {
  const stating = fromThrowing(() => {
    fstat(fd, (statFailure, stats) => {
      if (statFailure !== null) {
        closeUnread(fd, failureOfErrno(errnoOf(statFailure)), resolve)
        return
      }
      const seen = seenOf(stats)
      if (!seen.ok) closeUnread(fd, seen.error.failure, resolve)
      else if (seen.value.pipe) resolve({ kind: 'pipe', fd })
      else closeUnread(fd, NO_PIPE, resolve)
    })
  }, thrownOf)
  if (!stating.ok) closeUnread(fd, failureOfThrown(stating.error), resolve)
}

const probeReader = (absolute: string): Promise<ReaderProbe> =>
  new Promise<ReaderProbe>(resolve => {
    const opening = fromThrowing(() => {
      openFd(absolute, READ_FLAGS, (openFailure, fd) => {
        if (openFailure === null) statOpened(fd, resolve)
        else resolve(probeOfFailure(failureOfErrno(errnoOf(openFailure))))
      })
    }, thrownOf)
    if (!opening.ok) resolve(probeOfFailure(failureOfThrown(opening.error)))
  })

const probeAt = (absolute: Attempt<string>): Promise<ReaderProbe> => {
  if (!absolute.ok) return Promise.resolve(absolute.error.failure)
  return probeReader(absolute.value)
}

const failedThen = (failure: FailedChange, after: LineSource): LineSource => {
  let told = false
  const next = (): Promise<IteratorResult<PipeLine>> => {
    if (told) return after.next()
    told = true
    return Promise.resolve({ done: false, value: failure })
  }
  return { next, end: () => after.end() }
}

const failedLines = (failures: readonly FailedChange[]): LineSource =>
  failures.reduceRight((after: LineSource, failure: FailedChange): LineSource => failedThen(failure, after), NO_SOURCE)

const failuresOf = (outcomes: readonly Closed[]): readonly FailedChange[] =>
  outcomes.flatMap((outcome): readonly FailedChange[] => (outcome.kind === 'failed' ? [outcome] : []))

const unopenedSource = (probe: Unopened): LineSource => (probe.kind === 'failed' ? failedLines([probe]) : NO_SOURCE)

const destroyed = (input: Socket): Closed => {
  const destroying = fromThrowing(() => {
    input.destroy()
  }, thrownOf)
  return destroying.ok ? CLOSED : failureOfThrown(destroying.error)
}

const linesClosed = (lines: Interface): Closed => {
  const closing = fromThrowing(() => {
    lines.close()
  }, thrownOf)
  return closing.ok ? CLOSED : failureOfThrown(closing.error)
}

const socketOf = (fd: number): SocketMade => {
  const made = fromThrowing((): Socket => new Socket({ fd, readable: true, writable: false }), thrownOf)
  return made.ok ? { kind: 'socket', input: made.value } : failureOfThrown(made.error)
}

const linesOver = (input: Socket): OpenedLines => {
  const opened = fromThrowing((): ReadingLines => {
    const lines = createInterface({ input, crlfDelay: Infinity })
    return { kind: 'opened', input, lines, iterator: lines[Symbol.asyncIterator]() }
  }, thrownOf)
  return opened.ok ? opened.value : { kind: 'unopened', failures: [failureOfThrown(opened.error), ...failuresOf([destroyed(input)])] }
}

const linesOf = ({ input, lines, iterator }: ReadingLines, signal: AbortSignal): LineSource => {
  let ended = false
  let tail: LineSource = NO_SOURCE
  const close = (): void => {
    if (ended) return
    ended = true
    tail = failedLines(failuresOf([linesClosed(lines), destroyed(input)]))
  }
  if (signal.aborted) close()
  else {
    const watching = fromThrowing(() => {
      signal.addEventListener('abort', close, { once: true })
    }, thrownOf)
    if (!watching.ok) {
      close()
      tail = failedThen(failureOfThrown(watching.error), tail)
    }
  }
  const ending = (): void => {
    const unwatching = fromThrowing(() => {
      signal.removeEventListener('abort', close)
    }, thrownOf)
    close()
    if (!unwatching.ok) tail = failedThen(failureOfThrown(unwatching.error), tail)
  }
  return {
    next: () => {
      if (ended) return tail.next()
      return iterator.next().then(
        (result): IteratorResult<PipeLine> => (result.done === true ? ENDED : { done: false, value: { kind: 'line', text: result.value } }),
        (caught: unknown): IteratorResult<PipeLine> => {
          ending()
          return { done: false, value: failureOfErrno(errnoOf(caught)) }
        },
      )
    },
    end: () => {
      ending()
      return Promise.resolve(ENDED)
    },
  }
}

const sourceOf = (fd: number, signal: AbortSignal): LineSource | Promise<LineSource> => {
  const socket = socketOf(fd)
  if (socket.kind === 'failed') {
    return new Promise<Unopened>(resolve => {
      closeUnread(fd, socket, resolve)
    }).then(unopenedSource)
  }
  const opened = linesOver(socket.input)
  return opened.kind === 'unopened' ? failedLines(opened.failures) : linesOf(opened, signal)
}

const pipeLines = (absolute: Attempt<string>, signal: AbortSignal): AsyncIterator<PipeLine> => {
  const source = probeAt(absolute).then((probe): LineSource | Promise<LineSource> =>
    probe.kind === 'pipe' ? sourceOf(probe.fd, signal) : unopenedSource(probe),
  )
  return {
    next: () => source.then(lines => lines.next()),
    return: () => source.then(lines => lines.end()),
  }
}

const lineWritten = async (handle: FileHandle, line: string): Promise<WriteLineOutcome> => {
  const wrote = await Promise.resolve(handle)
    .then(file => file.write(`${line}\n`))
    .then(held, refused)
  const closed = await Promise.resolve(handle)
    .then(file => file.close())
    .then(held, refused)
  if (!wrote.ok) return wrote.error.failure
  return closed.ok ? WRITTEN : closed.error.failure
}

const nodeFilesOf = (root: string): Files => {
  const at = (path: string): Attempt<string> => {
    if (path === '') return ok(root)
    const joined = fromThrowing(() => join(root, path), thrownOf)
    if (!joined.ok) return err(changeFailed(failureOfThrown(joined.error)))
    return joined
  }

  const onDisk = async <T>(path: string, run: (absolute: string) => Promise<T>): Promise<Attempt<T>> => {
    const absolute = at(path)
    if (!absolute.ok) return absolute
    try {
      return ok(await run(absolute.value))
    } catch (caught) {
      return err(changeFailed(failureOfThrown(thrownOf(caught))))
    }
  }

  const changedAt = async (path: string, run: (absolute: string) => Promise<StepOutcome>): Promise<StepOutcome> => {
    const done = await onDisk(path, run)
    if (!done.ok) return done.error.failure
    return done.value
  }

  const look = async (path: string): Promise<Attempt<Seen>> => {
    const stats = await onDisk(path, absolute => lstat(absolute))
    if (!stats.ok) return stats
    return seenOf(stats.value)
  }

  const foundAt = async (path: string): Promise<Found> => {
    const seen = await look(path)
    if (seen.ok) return { kind: 'found', seen: seen.value }
    const { failure } = seen.error
    if (failure.reason === 'not-found' || failure.reason === 'not-a-directory') return ABSENT
    return failure
  }

  const entryAt = async (path: string): Promise<Found> => {
    for (const parent of parentsOf(path)) {
      const found = await foundAt(parent)
      if (found.kind === 'failed') return found
      if (!isDirectory(found)) return ABSENT
    }
    return foundAt(path)
  }

  const parentsOfPath = async (path: string): Promise<Parents> => {
    for (const parent of parentsOf(path)) {
      const found = await foundAt(parent)
      if (found.kind === 'failed') return found
      if (found.kind === 'absent') return READY
      if (!found.seen.directory) return failed('not-a-directory')
    }
    return READY
  }

  const makeParents = (path: string): Promise<StepOutcome> => {
    const [parent] = parentsOf(path).slice(-1)
    if (parent === undefined) return UNCHANGED()
    return changedAt(parent, absolute => mkdir(absolute, { recursive: true }).then(applied))
  }

  const fileContent = async (path: string, selected: boolean): Promise<Attempt<Uint8Array>> => {
    if (!selected) return ok(new Uint8Array())
    return onDisk(path, absolute => readFile(absolute))
  }

  const entryInto = async (path: string, selected: SelectedRoot, into: TreeEntry[]): Promise<Walked> => {
    const found = await look(path)
    if (!found.ok) return found.error.failure
    const seen = found.value
    if (seen.directory) {
      into.push({ path, kind: 'directory' })
      return selected.selects(path) || selected.reaches(path) ? walk(path, selected, into) : WALKED
    }
    if (seen.symlink) {
      const target = await onDisk(path, absolute => readlink(absolute))
      if (!target.ok) return target.error.failure
      into.push({ path, kind: 'symlink', target: target.value })
      return WALKED
    }
    if (!seen.file) return WALKED
    const content = await fileContent(path, selected.selects(path))
    if (!content.ok) return content.error.failure
    into.push({ path, kind: 'file', content: new Uint8Array(content.value), executable: seen.executable, links: seen.links })
    return WALKED
  }

  const walk = async (directory: string, selected: SelectedRoot, into: TreeEntry[]): Promise<Walked> => {
    const names = await onDisk(directory, absolute => readdir(absolute))
    if (!names.ok) return names.error.failure
    for (const name of names.value) {
      const entered = await entryInto(joinPath(directory, name), selected, into)
      if (entered.kind === 'failed') return entered
    }
    return WALKED
  }

  const EMPTY: Snapshot = { kind: 'snapshot', tree: { entries: [] } }

  const snapshot = async (selection: Selection): Promise<Snapshot> => {
    const selected = selectionMatcher(selection)
    if (!selected.ok) return failed('invalid-path')
    const { root: start, selects } = selected.value
    const found = await entryAt(start)
    if (found.kind === 'failed') return found
    if (!isDirectory(found)) return EMPTY
    const entries: TreeEntry[] = []
    const walked = await walk(start, selected.value, entries)
    return walked.kind === 'failed' ? walked : { kind: 'snapshot', tree: listedTree(entries, selects) }
  }

  const write = async (path: string, content: Uint8Array, executable: boolean): Promise<StepOutcome> => {
    const existing = await entryAt(path)
    if (existing.kind === 'failed') return existing
    if (isDirectory(existing)) return failed('is-a-directory')
    const parents = await parentsOfPath(path)
    if (parents.kind === 'failed') return parents
    const mode = executable ? EXECUTABLE : REGULAR
    const removeExisting = (): Promise<StepOutcome> => {
      if (existing.kind !== 'found') return UNCHANGED()
      return changedAt(path, absolute => rm(absolute).then(applied))
    }
    return inOrder([
      () => makeParents(path),
      removeExisting,
      () => changedAt(path, absolute => writeFile(absolute, content, { mode }).then(applied)),
      () => changedAt(path, absolute => chmod(absolute, mode).then(applied)),
    ])
  }

  const symlinkAt = async (path: string, target: string): Promise<StepOutcome> => {
    const existing = await entryAt(path)
    if (existing.kind === 'failed') return existing
    if (existing.kind === 'found') return failed('exists')
    const parents = await parentsOfPath(path)
    if (parents.kind === 'failed') return parents
    return inOrder([() => makeParents(path), () => changedAt(path, absolute => symlink(target, absolute).then(applied))])
  }

  const makeDirectory = async (path: string): Promise<StepOutcome> => {
    const existing = await entryAt(path)
    if (existing.kind === 'failed') return existing
    if (isDirectory(existing)) return APPLIED
    if (existing.kind === 'found') return failed('exists')
    const parents = await parentsOfPath(path)
    if (parents.kind === 'failed') return parents
    return changedAt(path, absolute => mkdir(absolute, { recursive: true }).then(applied))
  }

  const remove = async (path: string): Promise<StepOutcome> => {
    const existing = await entryAt(path)
    if (existing.kind === 'failed') return existing
    if (existing.kind === 'absent') return failed('not-found')
    return changedAt(path, absolute => rm(absolute, { recursive: true }).then(applied))
  }

  const move = async (from: string, to: string): Promise<StepOutcome> => {
    if (isWithin(to, from)) return failed('invalid-path')
    const source = await entryAt(from)
    if (source.kind === 'failed') return source
    if (source.kind === 'absent') return failed('not-found')
    const target = await entryAt(to)
    if (target.kind === 'failed') return target
    if (target.kind === 'found') return failed('exists')
    const parents = await parentsOfPath(to)
    if (parents.kind === 'failed') return parents
    return inOrder([() => makeParents(to), () => changedAt(from, absolute => rename(absolute, join(root, to)).then(applied))])
  }

  const hardLink = async (from: string, to: string): Promise<StepOutcome> => {
    const source = await entryAt(from)
    if (source.kind === 'failed') return source
    if (source.kind === 'absent') return failed('not-found')
    if (isDirectory(source)) return failed('is-a-directory')
    const target = await entryAt(to)
    if (target.kind === 'failed') return target
    if (target.kind === 'found') return failed('exists')
    const parents = await parentsOfPath(to)
    if (parents.kind === 'failed') return parents
    return inOrder([() => makeParents(to), () => changedAt(from, absolute => link(absolute, join(root, to)).then(applied))])
  }

  const stepOf = (change: Change): Promise<StepOutcome> => {
    if (change.kind === 'move' || change.kind === 'link') {
      const from = changedPath(change.from)
      const to = changedPath(change.to)
      if (!from.ok || !to.ok) return Promise.resolve(failed('invalid-path'))
      return change.kind === 'move' ? move(from.value, to.value) : hardLink(from.value, to.value)
    }
    const normalised = changedPath(change.path)
    if (!normalised.ok) return Promise.resolve(failed('invalid-path'))
    const path = normalised.value
    switch (change.kind) {
      case 'write':
        return write(path, change.content, change.executable)
      case 'symlink':
        return symlinkAt(path, change.target)
      case 'mkdir':
        return makeDirectory(path)
      case 'delete':
        return remove(path)
      case 'pipe':
        return Promise.resolve(failed('unsupported'))
    }
  }

  const readLines = (path: string, { signal }: { readonly signal: AbortSignal }): AsyncIterable<PipeLine> => {
    const normalised = changedPath(path)
    if (signal.aborted || !normalised.ok) return NO_LINES
    const lines = pipeLines(at(normalised.value), signal)
    return { [Symbol.asyncIterator]: () => lines }
  }

  const writeLine = async (path: string, line: string): Promise<WriteLineOutcome> => {
    const normalised = changedPath(path)
    if (!normalised.ok) return NOT_A_PIPE
    const found = await entryAt(normalised.value)
    if (found.kind === 'failed') return found
    if (found.kind === 'absent' || !found.seen.pipe) return NOT_A_PIPE
    const absolute = at(normalised.value)
    if (!absolute.ok) return absolute.error.failure
    const probe = await probePipe(absolute.value, WRITE_FLAGS)
    switch (probe.kind) {
      case 'pipe':
        return lineWritten(probe.handle, line)
      case 'no-reader':
        return NO_READER
      case 'none':
        return NOT_A_PIPE
      case 'failed':
        return probe
    }
  }

  return { snapshot, apply: changes => applyInOrder(changes, stepOf), readLines, writeLine }
}

export const createNodeFiles = (options: NodeFilesOptions): Files => nodeFilesOf(options.root)
