import { type ChildProcess, spawn, type StdioOptions } from 'node:child_process'
import { createRequire } from 'node:module'
import { join, relative, resolve as resolvePath } from 'node:path'
import { execPath, kill } from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'

import { concatBytes } from '@ai-swfactory-oss/bytes'
import type { FailedChange, Files } from '@ai-swfactory-oss/files'

import { captureFor, type HostFacts } from '../capture'
import { endingAfterLimit, type ObservedState } from '../domain/ending'
import { contentChanges, diffWalks, insidePathsOf, snapshotIncludeOf } from '../domain/in-place'
import { checkLocation } from '../domain/location'
import { fromThrowing, type Result } from '../domain/result'
import { packageFileOf, selectTarget } from '../domain/target'
import type {
  AttachedInvocation,
  AttachProcess,
  Ending,
  Invocation,
  LocationRefusal,
  ModuleEntryLocation,
  NativeTargetsLocation,
  NotStarted,
  NotStartedReason,
  Process,
} from '../types'
import { attachProgram, type ForwardedSignal, type Program } from './attach'
import { codeOf, codeTextOf, walkRoot } from './walk'

export type { ForwardedSignal } from './attach'
export { endOwnProcessAs } from './end-own-process'
export { createNodeOwnProcess } from './own-process'

type DeclaredLocation = NativeTargetsLocation | ModuleEntryLocation

type Declared = { readonly kind: 'declared'; readonly subject: string; readonly specifier: string } | NotStarted

type Ran = { readonly kind: 'ran'; readonly ending: Ending; readonly stdout: Uint8Array; readonly stderr: Uint8Array } | NotStarted

const notStarted = (reason: NotStartedReason, message: string): NotStarted => ({ kind: 'not-started', reason, message })

const reasonOf = (code: string): NotStartedReason => {
  if (code === 'ENOENT') return 'not-found'
  if (code === 'EACCES') return 'permission-denied'
  return 'other'
}

const didNotStart = (command: string, code: string): NotStarted =>
  notStarted(reasonOf(code), `the program ${command} did not start: ${code}`)

const notStartedBy =
  (command: string) =>
  (caught: unknown): NotStarted =>
    didNotStart(command, codeTextOf(codeOf(caught)))

const failureText = (failure: FailedChange): string => (failure.reason === 'unrecognised' ? failure.code : failure.reason)

const refusalOf = (refusal: LocationRefusal): string => {
  switch (refusal.kind) {
    case 'unknown-location':
      return `the location ${refusal.location} is neither a native target table nor a module entry`
    case 'unknown-target':
      return `the location names the target ${refusal.target}, which is not a known one`
  }
}

const declaredOf = (host: HostFacts, location: DeclaredLocation): Declared => {
  if ('module' in location) return { kind: 'declared', subject: `the module entry ${location.module}`, specifier: location.module }
  const selected = selectTarget(host, location.targets)
  if (!selected.ok) return notStarted('unsupported-host', `the location has no entry for the target ${selected.error.target}`)
  return { kind: 'declared', subject: `the target ${selected.value.target}`, specifier: selected.value.specifier }
}

const unresolvedOf = (subject: string, specifier: string, code: string): NotStarted => {
  if (code !== 'MODULE_NOT_FOUND') return notStarted('other', `${subject} did not start: ${specifier} could not be resolved: ${code}`)
  const { name, file } = packageFileOf(specifier)
  return notStarted('not-found', `${subject} did not start: the package ${name} is not installed, or has no file ${file.join('/')}`)
}

const declaredProgramOf = (
  root: string,
  host: HostFacts,
  location: DeclaredLocation,
  invocation: AttachedInvocation,
): Program | NotStarted => {
  const checked = checkLocation(location)
  if (!checked.ok) return notStarted('other', refusalOf(checked.error))
  const declared = declaredOf(host, location)
  if (declared.kind === 'not-started') return declared
  const { subject, specifier } = declared
  const paths = insidePathsOf(specifier, specifier, invocation.cwd, root)
  if (paths.kind === 'refused') return notStarted('other', paths.message)
  const resolved = fromThrowing(
    (): Program => {
      const entry = createRequire(location.anchor).resolve(specifier)
      const cwd = join(root, paths.cwd)
      if ('module' in location) return { kind: 'program', command: execPath, args: [entry, ...invocation.args], env: invocation.env, cwd }
      const folder = join(entry, ...packageFileOf(specifier).file.map(() => '..'))
      const insideFolder: (readonly [string, string])[] = []
      for (const [name, path] of Object.entries(location.env)) insideFolder.push([name, join(folder, path)])
      const env = { ...invocation.env, ...Object.fromEntries(insideFolder) }
      return { kind: 'program', command: entry, args: invocation.args, env, cwd }
    },
    caught => unresolvedOf(subject, specifier, codeTextOf(codeOf(caught))),
  )
  return resolved.ok ? resolved.value : resolved.error
}

const notPlaced = (caught: unknown): NotStarted =>
  notStarted('other', `the program could not be placed inside the root: ${codeTextOf(codeOf(caught))}`)

const programOf = (root: string, host: HostFacts, invocation: AttachedInvocation): Program | NotStarted => {
  const { location, args, env } = invocation
  if (typeof location !== 'string') return declaredProgramOf(root, host, location, invocation)
  const placed = fromThrowing((): Program | NotStarted => {
    const paths = insidePathsOf(relative(resolvePath(root), resolvePath(root, location)), location, invocation.cwd, root)
    if (paths.kind === 'refused') return notStarted('other', paths.message)
    return { kind: 'program', command: join(resolvePath(root), paths.inside), args, env, cwd: join(root, paths.cwd) }
  }, notPlaced)
  return placed.ok ? placed.value : placed.error
}

const startedOf = (timedOut: boolean, code: number | null, signal: string | null): Ending | NotStarted => {
  if (timedOut) return { kind: 'timed-out' }
  if (signal !== null) return { kind: 'signalled', signal }
  if (code !== null) return { kind: 'exited', exitCode: code }
  return notStarted('other', 'the program ended with neither an exit code nor a signal')
}

interface WatchFailure {
  readonly kind: 'watch-failed'
  readonly message: string
}

const watchFailureOf = (caught: unknown): WatchFailure => {
  if (caught instanceof Error) return { kind: 'watch-failed', message: caught.message }
  return { kind: 'watch-failed', message: 'watching the program failed with a value that is not an Error' }
}

const errorOf = (failure: WatchFailure): Error => new Error(failure.message)

const watch = (child: ChildProcess, command: string, invocation: Invocation): Promise<Ran> =>
  new Promise((resolve, reject) => {
    const stdout: Uint8Array[] = []
    const stderr: Uint8Array[] = []
    let timedOut = false
    let observed: ObservedState = { kind: 'running' }
    const watched = fromThrowing((): void => {
      const timer = setTimeout(() => {
        timedOut = true
        const { pid } = child
        if (pid !== undefined)
          new Promise<boolean>(resolve => {
            resolve(kill(-pid, 'SIGKILL'))
          }).catch(codeOf)
      }, invocation.timeLimitMs)
      const stopTimer = (): Result<void, WatchFailure> =>
        fromThrowing((): void => {
          clearTimeout(timer)
        }, watchFailureOf)
      if (child.stdout !== null) child.stdout.on('data', (chunk: Uint8Array) => stdout.push(chunk))
      if (child.stderr !== null) child.stderr.on('data', (chunk: Uint8Array) => stderr.push(chunk))
      child.on('error', (error: Error) => {
        const stopped = stopTimer()
        if (!stopped.ok) {
          reject(errorOf(stopped.error))
          return
        }
        resolve(didNotStart(command, codeTextOf(codeOf(error))))
      })
      child.on('exit', (code: number | null) => {
        if (timedOut) return
        if (code !== null) observed = { kind: 'exited', exitCode: code }
      })
      child.on('close', (code: number | null, signal: string | null) => {
        const stopped = stopTimer()
        if (!stopped.ok) {
          reject(errorOf(stopped.error))
          return
        }
        const started = startedOf(timedOut, code, signal)
        if (started.kind === 'not-started') {
          resolve(started)
          return
        }
        resolve({ kind: 'ran', ending: endingAfterLimit(started, observed), stdout: concatBytes(stdout), stderr: concatBytes(stderr) })
      })
      if (child.stdin !== null) {
        child.stdin.on('error', () => undefined)
        child.stdin.end(invocation.stdin)
      }
    }, watchFailureOf)
    if (!watched.ok) reject(errorOf(watched.error))
  })

const run = ({ command, args, env, cwd }: Program, invocation: Invocation): Promise<Ran> =>
  new Promise<ChildProcess>(resolve => {
    const stdio: StdioOptions = invocation.stdin.length === 0 ? ['ignore', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe']
    resolve(spawn(command, args, { cwd, env: { ...env }, detached: true, stdio }))
  }).then(child => watch(child, command, invocation), notStartedBy(command))

export const createNodeProcess = (
  data: { readonly root: string; readonly host: HostFacts },
  ports: { readonly files: Files },
): Process => ({
  execute: async invocation => {
    if (captureFor(data.host) === 'overlay') {
      return notStarted('unsupported-host', `the node adapter has no overlay branch yet, so it does not run on ${data.host.os}`)
    }
    const program = programOf(data.root, data.host, invocation)
    if (program.kind === 'not-started') return program

    const before = await walkRoot(data.root)
    if (before.kind === 'failed')
      return notStarted('other', `the root ${data.root} could not be walked before the run: ${failureText(before)}`)
    const ran = await run(program, invocation)
    if (ran.kind === 'not-started') return ran
    const { ending, stdout, stderr } = ran
    const after = await walkRoot(data.root)
    if (after.kind === 'failed') return { kind: 'unread-changes', ending, stdout, stderr, failure: after }
    const diff = diffWalks(before.entries, after.entries)
    if (diff.contentPaths.length === 0) return { ...ending, stdout, stderr, changes: diff.changes }

    const snapshot = await ports.files.snapshot({ root: '', include: snapshotIncludeOf(diff.contentPaths), exclude: [] })
    if (snapshot.kind === 'failed') return { kind: 'unread-changes', ending, stdout, stderr, failure: snapshot }
    return { ...ending, stdout, stderr, changes: [...diff.changes, ...contentChanges(diff.contentPaths, snapshot.tree)] }
  },
})

export const createUncapturedNodeProcess = (data: { readonly root: string; readonly host: HostFacts }): Process => ({
  execute: async invocation => {
    const program = programOf(data.root, data.host, invocation)
    if (program.kind === 'not-started') return program
    const ran = await run(program, invocation)
    if (ran.kind === 'not-started') return ran
    const { ending, stdout, stderr } = ran
    return { ...ending, stdout, stderr, changes: [] }
  },
})

export const createNodeAttachProcess = (data: {
  readonly root: string
  readonly host: HostFacts
  readonly forward: readonly ForwardedSignal[]
}): AttachProcess => ({
  attach: async (invocation, stdio) => {
    const program = programOf(data.root, data.host, invocation)
    if (program.kind === 'not-started') return program
    const ended = await attachProgram(program, stdio, data.forward)
    return ended.kind === 'start-failed' ? didNotStart(program.command, ended.code) : ended
  },
})
