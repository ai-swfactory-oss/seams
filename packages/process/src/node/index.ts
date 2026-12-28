import { type ChildProcess, spawn, type StdioOptions } from 'node:child_process'
import { join, relative, resolve as resolvePath } from 'node:path'
import { kill } from 'node:process'
import { clearTimeout, setTimeout } from 'node:timers'

import { concatBytes } from '@ai-swfactory-oss/bytes'
import type { FailedChange, Files } from '@ai-swfactory-oss/files'

import { captureFor, type HostFacts } from '../domain/capture'
import { endingAfterLimit, type ObservedState } from '../domain/ending'
import { contentChanges, diffWalks, insidePathsOf, snapshotIncludeOf } from '../domain/in-place'
import type { Ending, Invocation, NotStarted, NotStartedReason, Process } from '../types'
import { codeOf, walkRoot } from './walk'

export { createNodeOwnProcess } from './own-process'

type Target = { readonly kind: 'target'; readonly command: string; readonly cwd: string } | NotStarted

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

const targetOf = (root: string, invocation: Invocation): Target => {
  const { location } = invocation
  if (typeof location !== 'string') {
    return notStarted('other', `the node adapter runs only a path inside its root, and ${JSON.stringify(location)} is not one`)
  }
  const paths = insidePathsOf(relative(resolvePath(root), resolvePath(root, location)), location, invocation.cwd, root)
  if (paths.kind === 'refused') return notStarted('other', paths.message)
  return { kind: 'target', command: join(resolvePath(root), paths.inside), cwd: join(root, paths.cwd) }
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

const run = (command: string, cwd: string, invocation: Invocation): Promise<Ran> =>
  new Promise<ChildProcess>(resolve => {
    const stdio: StdioOptions = invocation.stdin.length === 0 ? ['ignore', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe']
    resolve(spawn(command, invocation.args, { cwd, env: { ...invocation.env }, detached: true, stdio }))
  }).then(child => watch(child, command, invocation), notStartedBy(command))

export const createNodeProcess = (
  data: { readonly root: string; readonly host: HostFacts },
  ports: { readonly files: Files },
): Process => ({
  execute: async invocation => {
    if (captureFor(data.host) === 'overlay') {
      return notStarted('unsupported-host', `the node adapter has no overlay branch yet, so it does not run on ${data.host.os}`)
    }
    const target = targetOf(data.root, invocation)
    if (target.kind === 'not-started') return target

    const before = await walkRoot(data.root)
    if (before.kind === 'failed')
      return notStarted('other', `the root ${data.root} could not be walked before the run: ${failureText(before)}`)
    const ran = await run(target.command, target.cwd, invocation)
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
