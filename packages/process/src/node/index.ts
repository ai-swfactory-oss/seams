import { type ChildProcess, spawn, type StdioOptions } from 'node:child_process'
import { createRequire } from 'node:module'
import { join, relative, resolve as resolvePath } from 'node:path'
import { execPath, kill } from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'

import { concatBytes } from '@ai-swfactory-oss/bytes'
import type { FailedChange, Files } from '@ai-swfactory-oss/files'

import { captureFor, type HostFacts } from '../domain/capture'
import { endingAfterLimit, type ObservedState } from '../domain/ending'
import { contentChanges, diffWalks, insidePathsOf, snapshotIncludeOf } from '../domain/in-place'
import { checkLocation } from '../domain/location'
import { packageFileOf, resolving, selectTarget } from '../domain/target'
import type {
  CheckedLocation,
  Ending,
  Invocation,
  ModuleEntryLocation,
  NativeTargetsLocation,
  NotStarted,
  NotStartedReason,
  Process,
} from '../types'
import { codeOf, walkRoot } from './walk'

export { createNodeOwnProcess } from './own-process'

interface Program {
  readonly kind: 'program'
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  readonly cwd: string
}

type DeclaredLocation = NativeTargetsLocation | ModuleEntryLocation

type Declared = { readonly kind: 'declared'; readonly subject: string; readonly specifier: string } | NotStarted

type Ran = { readonly kind: 'ran'; readonly ending: Ending; readonly stdout: Uint8Array; readonly stderr: Uint8Array } | NotStarted

const notStarted = (reason: NotStartedReason, message: string): NotStarted => ({ kind: 'not-started', reason, message })

const reasonOf = (caught: unknown): NotStartedReason => {
  const code = codeOf(caught)
  if (code === 'ENOENT') return 'not-found'
  if (code === 'EACCES') return 'permission-denied'
  return 'other'
}

const notStartedBy =
  (command: string) =>
  (caught: unknown): NotStarted =>
    notStarted(reasonOf(caught), `the program ${command} did not start: ${codeOf(caught)}`)

const failureText = (failure: FailedChange): string => (failure.reason === 'unrecognised' ? failure.code : failure.reason)

const refusalOf = (checked: CheckedLocation): string | undefined => {
  if (checked.kind === 'unknown-location') return `the location ${checked.location} is neither a native target table nor a module entry`
  if (checked.kind === 'unknown-target') return `the location names the target ${checked.target}, which is not a known one`
  return undefined
}

const declaredOf = (host: HostFacts, location: DeclaredLocation): Declared => {
  if ('module' in location) return { kind: 'declared', subject: `the module entry ${location.module}`, specifier: location.module }
  const selected = selectTarget(host, location.targets)
  if (selected.kind === 'no-entry') return notStarted('unsupported-host', `the location has no entry for the target ${selected.target}`)
  return { kind: 'declared', subject: `the target ${selected.target}`, specifier: selected.specifier }
}

const unresolvedOf = (subject: string, specifier: string, code: string): NotStarted => {
  if (code !== 'MODULE_NOT_FOUND') return notStarted('other', `${subject} did not start: ${specifier} could not be resolved: ${code}`)
  const { name, file } = packageFileOf(specifier)
  return notStarted('not-found', `${subject} did not start: the package ${name} is not installed, or has no file ${file.join('/')}`)
}

const declaredProgramOf = (root: string, host: HostFacts, location: DeclaredLocation, invocation: Invocation): Program | NotStarted => {
  const checked = resolving(() => checkLocation(location))
  if (!checked.ok) return notStarted('other', `the location could not be checked: ${checked.error.code}`)
  const refusal = refusalOf(checked.value)
  if (refusal !== undefined) return notStarted('other', refusal)
  const declared = declaredOf(host, location)
  if (declared.kind === 'not-started') return declared
  const { subject, specifier } = declared
  const paths = insidePathsOf(specifier, specifier, invocation.cwd, root)
  if (paths.kind === 'refused') return notStarted('other', paths.message)
  const resolved = resolving((): Program => {
    const entry = createRequire(location.anchor).resolve(specifier)
    const cwd = join(root, paths.cwd)
    if ('module' in location) return { kind: 'program', command: execPath, args: [entry, ...invocation.args], env: invocation.env, cwd }
    const folder = join(entry, ...packageFileOf(specifier).file.map(() => '..'))
    const env = Object.fromEntries(Object.entries(location.env).map(([name, path]) => [name, join(folder, path)]))
    return { kind: 'program', command: entry, args: invocation.args, env: { ...invocation.env, ...env }, cwd }
  })
  return resolved.ok ? resolved.value : unresolvedOf(subject, specifier, resolved.error.code)
}

const programOf = (root: string, host: HostFacts, invocation: Invocation): Program | NotStarted => {
  const { location, args, env } = invocation
  if (typeof location !== 'string') return declaredProgramOf(root, host, location, invocation)
  const paths = insidePathsOf(relative(resolvePath(root), resolvePath(root, location)), location, invocation.cwd, root)
  if (paths.kind === 'refused') return notStarted('other', paths.message)
  return { kind: 'program', command: join(resolvePath(root), paths.inside), args, env, cwd: join(root, paths.cwd) }
}

const startedOf = (timedOut: boolean, code: number | null, signal: string | null): Ending | NotStarted => {
  if (timedOut) return { kind: 'timed-out' }
  if (signal !== null) return { kind: 'signalled', signal }
  if (code !== null) return { kind: 'exited', exitCode: code }
  return notStarted('other', 'the program ended with neither an exit code nor a signal')
}

const watch = (child: ChildProcess, command: string, invocation: Invocation): Promise<Ran> =>
  new Promise(resolve => {
    const stdout: Uint8Array[] = []
    const stderr: Uint8Array[] = []
    let timedOut = false
    let observed: ObservedState = { kind: 'running' }
    const timer = setTimeout(() => {
      timedOut = true
      const { pid } = child
      if (pid !== undefined)
        new Promise<boolean>(resolve => {
          resolve(kill(-pid, 'SIGKILL'))
        }).catch(codeOf)
    }, invocation.timeLimitMs)
    if (child.stdout !== null) child.stdout.on('data', (chunk: Uint8Array) => stdout.push(chunk))
    if (child.stderr !== null) child.stderr.on('data', (chunk: Uint8Array) => stderr.push(chunk))
    child.on('error', (error: Error) => {
      clearTimeout(timer)
      resolve(notStarted(reasonOf(error), `the program ${command} did not start: ${codeOf(error)}`))
    })
    child.on('exit', (code: number | null) => {
      if (timedOut) return
      if (code !== null) observed = { kind: 'exited', exitCode: code }
    })
    child.on('close', (code: number | null, signal: string | null) => {
      clearTimeout(timer)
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
