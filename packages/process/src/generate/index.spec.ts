import { assert, beforeAll, describe, expect, it } from 'vitest'

import type { InvocationJson } from '../index'
import { createMemoryProcess, type MemoryProcess } from '../memory/index'
import type { AttachedEntryJson, Location, ProcessEntryJson } from '../types'
import { generateAttachedEntries, generateProcessEntries } from './index'

const LINT_ENTRY: ProcessEntryJson = {
  invocation: {
    program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
    args: ['-f', 'parsable', 'a.yaml'],
    cwd: '',
    env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
    input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 }] },
    stdin: '',
    timeLimitMs: 30000,
  },
  execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [] },
}

const LINT_LOCATION: Location = {
  anchor: 'file:///app/node_modules/@ai-swfactory-oss/yamllint/dist/index.js',
  targets: {
    'linux-x64-glibc': '@ai-swfactory-oss/yamllint-linux-x64-glibc/bin/yamllint',
    'darwin-arm64': '@ai-swfactory-oss/yamllint-darwin-arm64/bin/yamllint',
  },
  env: {},
}

const WITH_A_DUPLICATE_PATH: InvocationJson = {
  ...LINT_ENTRY.invocation,
  input: {
    entries: [
      { path: 'config.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 },
      { path: 'config.yaml', kind: 'file', content: 'YTogMgo=', executable: false, links: 1 },
    ],
  },
}

const WITH_A_NON_EMPTY_DIRECTORY: InvocationJson = {
  ...LINT_ENTRY.invocation,
  input: {
    entries: [
      { path: 'config', kind: 'directory' },
      { path: 'config/a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 },
    ],
  },
}

describe('the process generator over a memory process with no entry', () => {
  let memory: MemoryProcess

  beforeAll(() => {
    const created = createMemoryProcess({ entries: [] })
    assert(created.kind === 'process', 'the memory process state is refused')
    memory = created.process
  })

  it('the process generator refuses a run whose location takes no form, naming the run and the location, and runs nothing', async () => {
    expect(
      await generateProcessEntries(
        {
          runs: [
            { invocation: LINT_ENTRY.invocation, location: 'bin/yamllint' },
            { invocation: LINT_ENTRY.invocation, location: '/usr/bin/yamllint' },
          ],
        },
        { process: memory },
      ),
    ).toEqual({ kind: 'unknown-location', location: '/usr/bin/yamllint', run: 2 })
  })

  it('the process generator refuses a run whose target key is not a target, naming the key', async () => {
    expect(
      await generateProcessEntries(
        {
          runs: [
            {
              invocation: LINT_ENTRY.invocation,
              location: {
                anchor: 'file:///app/node_modules/@ai-swfactory-oss/git/dist/index.js',
                targets: { 'linux-amd64': 'git-x/bin/git' },
                env: { GIT_EXEC_PATH: 'git/libexec/git-core', GIT_TEMPLATE_DIR: 'git/share/git-core/templates' },
              },
            },
          ],
        },
        { process: memory },
      ),
    ).toEqual({ kind: 'unknown-target', target: 'linux-amd64', run: 1 })
  })
})

describe('the process generator over a memory process with one entry', () => {
  let memory: MemoryProcess

  beforeAll(() => {
    const created = createMemoryProcess({ entries: [LINT_ENTRY] })
    assert(created.kind === 'process', 'the memory process state is refused')
    memory = created.process
  })

  it('the process generator returns the duplicate-path refusal naming the run whose input repeats a path', async () => {
    expect(
      await generateProcessEntries(
        {
          runs: [
            { invocation: LINT_ENTRY.invocation, location: LINT_LOCATION },
            { invocation: WITH_A_DUPLICATE_PATH, location: LINT_LOCATION },
          ],
        },
        { process: memory },
      ),
    ).toEqual({ kind: 'duplicate-path', path: 'config.yaml', run: 2 })
  })

  it('memory matches invocations ignoring location and records the whole entry', async () => {
    expect(
      await generateProcessEntries({ runs: [{ invocation: LINT_ENTRY.invocation, location: LINT_LOCATION }] }, { process: memory }),
    ).toEqual({ kind: 'entries', state: { entries: [LINT_ENTRY] } })
  })

  it('the process generator refuses a run whose input holds a non-empty directory, as data naming the run and the path', async () => {
    expect(
      await generateProcessEntries(
        {
          runs: [
            { invocation: LINT_ENTRY.invocation, location: LINT_LOCATION },
            { invocation: WITH_A_NON_EMPTY_DIRECTORY, location: LINT_LOCATION },
          ],
        },
        { process: memory },
      ),
    ).toEqual({ kind: 'non-empty-directory', path: 'config', run: 2 })
  })
})

const ATTACHED_ENTRY: AttachedEntryJson = {
  invocation: {
    program: { package: 'sh', version: '1.0.0' },
    args: ['-c', 'printf out; printf err >&2; exit 3'],
    cwd: '',
    env: {},
  },
  attached: { kind: 'exited', exitCode: 3, stdout: 'b3V0', stderr: 'ZXJy' },
}

describe('the attach recorder over a memory process with one attached entry', () => {
  let memory: MemoryProcess

  beforeAll(() => {
    const created = createMemoryProcess({ entries: [ATTACHED_ENTRY] })
    assert(created.kind === 'process', 'the memory process state is refused')
    memory = created.process
  })

  it("the attach recorder records an attached sh -c run's invocation, its stdout and stderr bytes and its ending as an attached entry", async () => {
    expect(
      await generateAttachedEntries({ runs: [{ invocation: ATTACHED_ENTRY.invocation, location: 'sh' }] }, { process: memory }),
    ).toStrictEqual({ kind: 'entries', state: { entries: [ATTACHED_ENTRY] } })
  })
})
