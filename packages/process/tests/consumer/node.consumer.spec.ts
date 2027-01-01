import type { AttachedInvocation, AttachedStdio, AttachProcess, Invocation, Process } from '@ai-swfactory-oss/process'
import { createNodeAttachProcess, createUncapturedNodeProcess } from '@ai-swfactory-oss/process/node'
import { beforeAll, describe, expect, it } from 'vitest'

const SHELL: Invocation = {
  program: { package: 'sh', version: '1.0.0' },
  location: 'bin/sh',
  args: [],
  cwd: '',
  env: {},
  input: { entries: [] },
  stdin: new Uint8Array(),
  timeLimitMs: 10000,
}

const ATTACHED_SHELL: AttachedInvocation = {
  program: { package: 'sh', version: '1.0.0' },
  location: 'bin/sh',
  args: [],
  cwd: '',
  env: {},
}

const SHARED: AttachedStdio = { stdin: { kind: 'shared' }, stdout: { kind: 'shared' }, stderr: { kind: 'shared' } }

const SIGNAL_THE_CALLER = 'ulimit -c 0; kill -s "$1" "$PPID"; exec /bin/sleep 30'

describe('a location that the node adapter does not start', () => {
  let node: Process
  let notInstalled: Invocation
  let noEntryForTheHost: Invocation
  let outsideTheRoot: Invocation
  let ofNeitherForm: Invocation

  beforeAll(() => {
    node = createUncapturedNodeProcess({ root: '/app', host: { os: 'darwin', arch: 'arm64', libc: 'musl' } })
    notInstalled = {
      ...SHELL,
      location: {
        anchor: 'file:///app/node_modules/@ai-swfactory-oss/yamllint/dist/index.js',
        targets: { 'darwin-arm64': '@ai-swfactory-oss/yamllint-darwin-arm64/bin/yamllint' },
        env: {},
      },
    }
    noEntryForTheHost = {
      ...SHELL,
      location: {
        anchor: 'file:///app/node_modules/@ai-swfactory-oss/yamllint/dist/index.js',
        targets: { 'linux-x64-glibc': '@ai-swfactory-oss/yamllint-linux-x64-glibc/bin/yamllint' },
        env: {},
      },
    }
    outsideTheRoot = { ...SHELL, location: '../outside.sh' }
    ofNeitherForm = { ...SHELL, location: { anchor: 'file:///x/index.js', module: 'bin' } }
  })

  it('a selected package that is not installed gives a not-started outcome naming the target and execute does not throw', async () => {
    expect(await node.execute(notInstalled)).toStrictEqual({
      kind: 'not-started',
      reason: 'not-found',
      message:
        'the target darwin-arm64 did not start: the package @ai-swfactory-oss/yamllint-darwin-arm64 is not installed, or has no file bin/yamllint',
    })
  })

  it('a host matching no table entry gives a not-started outcome naming the target and execute does not throw', async () => {
    expect(await node.execute(noEntryForTheHost)).toStrictEqual({
      kind: 'not-started',
      reason: 'unsupported-host',
      message: 'the location has no entry for the target darwin-arm64',
    })
  })

  it('a path outside root is refused as data naming the location', async () => {
    expect(await node.execute(outsideTheRoot)).toStrictEqual({
      kind: 'not-started',
      reason: 'other',
      message: 'the location ../outside.sh is outside the root /app',
    })
  })

  it('a location that is neither a native target table nor a module entry is refused as data naming the location', async () => {
    expect(await node.execute(ofNeitherForm)).toStrictEqual({
      kind: 'not-started',
      reason: 'other',
      message: 'the location {"anchor":"file:///x/index.js","module":"bin"} is neither a native target table nor a module entry',
    })
  })
})

describe('a program of the system run by the node adapter that looks for no changes', () => {
  let node: Process
  let printEnvironment: Invocation
  let printFolderAndStdin: Invocation
  let printBothAndExit: Invocation
  let outliveTheLimit: Invocation

  beforeAll(() => {
    node = createUncapturedNodeProcess({ root: '/', host: { os: 'linux', arch: 'x64', libc: 'glibc' } })
    printEnvironment = { ...SHELL, location: 'usr/bin/env', env: { GREETING: 'hello' } }
    printFolderAndStdin = { ...SHELL, args: ['-c', 'pwd; exec /bin/cat'], cwd: 'usr', stdin: new Uint8Array([105, 110, 10]) }
    printBothAndExit = { ...SHELL, args: ['-c', 'printf out; printf err >&2; exit 3'] }
    outliveTheLimit = { ...SHELL, args: ['-c', '/bin/sleep 30 & wait'], timeLimitMs: 500 }
  })

  it('an uncaptured run gets exactly the environment of its invocation', async () => {
    expect(await node.execute(printEnvironment)).toStrictEqual({
      kind: 'exited',
      exitCode: 0,
      stdout: new Uint8Array([71, 82, 69, 69, 84, 73, 78, 71, 61, 104, 101, 108, 108, 111, 10]),
      stderr: new Uint8Array(),
      changes: [],
    })
  })

  it('an uncaptured run gets the working directory and stdin of its invocation', async () => {
    expect(await node.execute(printFolderAndStdin)).toStrictEqual({
      kind: 'exited',
      exitCode: 0,
      stdout: new Uint8Array([47, 117, 115, 114, 10, 105, 110, 10]),
      stderr: new Uint8Array(),
      changes: [],
    })
  })

  it('an uncaptured run on a linux host returns its ending and output', async () => {
    expect(await node.execute(printBothAndExit)).toStrictEqual({
      kind: 'exited',
      exitCode: 3,
      stdout: new Uint8Array([111, 117, 116]),
      stderr: new Uint8Array([101, 114, 114]),
      changes: [],
    })
  })

  it('an uncaptured run ends timed-out at its time limit and the processes it started are ended with it', async () => {
    expect(await node.execute(outliveTheLimit)).toStrictEqual({
      kind: 'timed-out',
      stdout: new Uint8Array(),
      stderr: new Uint8Array(),
      changes: [],
    })
  })
})

describe('the attached run of the node adapter', () => {
  let attached: AttachProcess

  beforeAll(() => {
    attached = createNodeAttachProcess({
      root: '/',
      host: { os: 'linux', arch: 'x64', libc: 'glibc' },
      forward: ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'],
    })
  })

  it("an attached run returns exited with the child's exit code", async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, args: ['-c', 'exit 3'] }, SHARED)).toStrictEqual({ kind: 'exited', exitCode: 3 })
  })

  it('an attached program that cannot be started gives a not-started outcome and attach does not throw', async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, location: 'process-node-missing' }, SHARED)).toStrictEqual({
      kind: 'not-started',
      reason: 'not-found',
      message: 'the program /process-node-missing did not start: ENOENT',
    })
  })

  it('SIGINT sent to the caller ends the attached run with SIGINT', async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, args: ['-c', SIGNAL_THE_CALLER, 'sh', 'INT'] }, SHARED)).toStrictEqual({
      kind: 'signalled',
      signal: 'SIGINT',
    })
  })

  it('SIGTERM sent to the caller ends the attached run with SIGTERM', async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, args: ['-c', SIGNAL_THE_CALLER, 'sh', 'TERM'] }, SHARED)).toStrictEqual({
      kind: 'signalled',
      signal: 'SIGTERM',
    })
  })

  it('SIGHUP sent to the caller ends the attached run with SIGHUP', async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, args: ['-c', SIGNAL_THE_CALLER, 'sh', 'HUP'] }, SHARED)).toStrictEqual({
      kind: 'signalled',
      signal: 'SIGHUP',
    })
  })

  it('SIGQUIT sent to the caller ends the attached run with SIGQUIT', async () => {
    expect(await attached.attach({ ...ATTACHED_SHELL, args: ['-c', SIGNAL_THE_CALLER, 'sh', 'QUIT'] }, SHARED)).toStrictEqual({
      kind: 'signalled',
      signal: 'SIGQUIT',
    })
  })
})
