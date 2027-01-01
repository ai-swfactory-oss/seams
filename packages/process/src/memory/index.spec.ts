import { assert, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { parseProcessState } from '../generate/index'
import type { AttachedInvocation, Invocation, InvocationJson, ProcessEntryJson, ProcessState } from '../types'
import { createMemoryCollector, createMemoryProcess, type MemoryCollector, type MemoryProcess } from './index'

const WITHOUT_INPUT: InvocationJson = {
  program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
  args: ['-f', 'parsable', 'a.yaml'],
  cwd: '',
  env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
  input: { entries: [] },
  stdin: '',
  timeLimitMs: 30000,
}

const LINT_INVOCATION: InvocationJson = {
  ...WITHOUT_INPUT,
  input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 }] },
}

const LINT_ENTRY: ProcessEntryJson = {
  invocation: LINT_INVOCATION,
  execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [] },
}

it('a memory process from a state that holds an execution whose stdout is not base64 is a refusal', () => {
  expect(
    createMemoryProcess({
      entries: [
        {
          invocation: LINT_INVOCATION,
          execution: { kind: 'exited', exitCode: 0, stdout: 'not base64!', stderr: '', changes: [] },
        },
      ],
    }),
  ).toStrictEqual({ kind: 'invalid-state', at: 'entries[0].execution.stdout' })
})

it('a memory process from a state that holds an execution whose stderr is not base64 is a refusal', () => {
  expect(
    createMemoryProcess({
      entries: [
        {
          invocation: LINT_INVOCATION,
          execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: 'not base64!', changes: [] },
        },
      ],
    }),
  ).toStrictEqual({ kind: 'invalid-state', at: 'entries[0].execution.stderr' })
})

it('a memory process from a state that holds an execution whose written content is not base64 is a refusal', () => {
  expect(
    createMemoryProcess({
      entries: [
        {
          invocation: LINT_INVOCATION,
          execution: {
            kind: 'exited',
            exitCode: 0,
            stdout: '',
            stderr: '',
            changes: [{ kind: 'write', path: 'out.txt', content: 'not base64!', executable: false }],
          },
        },
      ],
    }),
  ).toStrictEqual({ kind: 'invalid-state', at: 'entries[0].execution.changes' })
})

const ENTRY_WITH_A_NON_EMPTY_DIRECTORY: ProcessEntryJson = {
  ...LINT_ENTRY,
  invocation: {
    ...LINT_ENTRY.invocation,
    input: {
      entries: [
        { path: 'config', kind: 'directory' },
        { path: 'config/a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 },
      ],
    },
  },
}

const STATE: ProcessState = { entries: [ENTRY_WITH_A_NON_EMPTY_DIRECTORY] }

it('a process state whose input holds a non-empty directory is refused by the memory process as the whole invalid-state refusal', () => {
  expect(createMemoryProcess(STATE)).toEqual({ kind: 'invalid-state', at: 'entries[0].invocation.input' })
})

it('rejects two entries for the same invocation, even with different executions', () => {
  expect(
    createMemoryProcess({
      entries: [
        { ...LINT_ENTRY, invocation: WITHOUT_INPUT },
        { invocation: WITHOUT_INPUT, execution: { kind: 'timed-out', stdout: '', stderr: '', changes: [] } },
      ],
    }),
  ).toEqual({ kind: 'duplicate-invocation', invocation: WITHOUT_INPUT })
})

describe('the memory process with no entry for an invocation', () => {
  let memory: MemoryProcess
  let withoutInput: Invocation

  beforeAll(() => {
    const created = createMemoryProcess({ entries: [LINT_ENTRY] })
    assert(created.kind === 'process', 'the memory process state is refused')
    memory = created.process
    withoutInput = {
      program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
      location: 'bin/yamllint',
      args: ['-f', 'parsable', 'a.yaml'],
      cwd: '',
      env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
      input: { entries: [] },
      stdin: new Uint8Array(),
      timeLimitMs: 30000,
    }
  })

  it('returns unknown-invocation with the invocation for a different input tree', async () => {
    expect(await memory.execute(withoutInput)).toEqual({
      kind: 'unknown-invocation',
      invocation: {
        program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
        args: ['-f', 'parsable', 'a.yaml'],
        cwd: '',
        env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
        input: { entries: [] },
        stdin: '',
        timeLimitMs: 30000,
      },
    })
  })
})

const ATTACHED: AttachedInvocation = {
  program: { package: 'sh', version: '1.0.0' },
  location: 'sh',
  args: ['-c', 'printf out; printf err >&2; exit 3'],
  cwd: '',
  env: {},
}

const ATTACHED_STATE = {
  entries: [
    {
      invocation: {
        program: { package: 'sh', version: '1.0.0' },
        args: ['-c', 'printf out; printf err >&2; exit 3'],
        cwd: '',
        env: {},
      },
      attached: { kind: 'exited', exitCode: 3, stdout: 'b3V0', stderr: 'ZXJy' },
    },
  ],
}

describe('the memory process with a recorded attached run', () => {
  let memory: MemoryProcess
  let stdout: MemoryCollector
  let stderr: MemoryCollector

  beforeEach(() => {
    const state = parseProcessState(ATTACHED_STATE)
    assert(state.ok, 'the state with an attached run is refused')
    const created = createMemoryProcess(state.value)
    assert(created.kind === 'process', 'the memory process state is refused')
    memory = created.process
    stdout = createMemoryCollector({ written: [] })
    stderr = createMemoryCollector({ written: [] })
  })

  it('the memory adapter returns the ending of a recorded attached run', async () => {
    expect(
      await memory.attach(ATTACHED, {
        stdin: { kind: 'shared' },
        stdout: { kind: 'given', collector: stdout },
        stderr: { kind: 'given', collector: stderr },
      }),
    ).toStrictEqual({ kind: 'exited', exitCode: 3 })
  })

  describe('after the run is attached', () => {
    beforeEach(async () => {
      await memory.attach(ATTACHED, {
        stdin: { kind: 'shared' },
        stdout: { kind: 'given', collector: stdout },
        stderr: { kind: 'given', collector: stderr },
      })
    })

    it("the memory adapter replays the run's stdout into the given collector", () => {
      expect(stdout.state()).toStrictEqual({ written: ['b3V0'] })
    })

    it("the memory adapter replays the run's stderr into the given collector", () => {
      expect(stderr.state()).toStrictEqual({ written: ['ZXJy'] })
    })
  })
})
