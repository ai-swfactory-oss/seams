import { assert, beforeAll, describe, expect, it } from 'vitest'

import generated from '../../tests/generated/node-results.json'
import { parseProcessState } from '../generate/index'
import type { AttachOutcome, Invocation, InvocationJson, ProcessEntryJson, ProcessState } from '../types'
import { createMemoryCollector, createMemoryProcess, type MemoryCollectorState, type MemoryProcess } from './index'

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

const INVALID: readonly (readonly [string, ProcessState, string])[] = [
  [
    'an execution whose stdout is not base64',
    { entries: [{ ...LINT_ENTRY, execution: { kind: 'exited', exitCode: 0, stdout: 'not base64!', stderr: '', changes: [] } }] },
    'entries[0].execution.stdout',
  ],
  [
    'an execution whose stderr is not base64',
    { entries: [{ ...LINT_ENTRY, execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: 'not base64!', changes: [] } }] },
    'entries[0].execution.stderr',
  ],
  [
    'an execution whose written content is not base64',
    {
      entries: [
        {
          ...LINT_ENTRY,
          execution: {
            kind: 'exited',
            exitCode: 0,
            stdout: '',
            stderr: '',
            changes: [{ kind: 'write', path: 'out.txt', content: 'not base64!', executable: false }],
          },
        },
      ],
    },
    'entries[0].execution.changes',
  ],
]

it.each(INVALID)('a memory process from an invalid state is a refusal: the state holds %s', (_, state, at) => {
  expect(createMemoryProcess(state)).toEqual({ kind: 'invalid-state', at })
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

describe('the memory process with a generated attached run', () => {
  let replayed: { readonly outcome: AttachOutcome; readonly stdout: MemoryCollectorState; readonly stderr: MemoryCollectorState }

  beforeAll(async () => {
    const state = parseProcessState(JSON.parse(generated.attachRecorder.state))
    assert(state.ok, 'the generated state is refused')
    const created = createMemoryProcess(state.value)
    assert(created.kind === 'process', 'the memory process state is refused')
    const stdout = createMemoryCollector({ written: [] })
    const stderr = createMemoryCollector({ written: [] })
    const outcome = await created.process.attach(
      {
        program: { package: 'sh', version: '1.0.0' },
        location: 'sh',
        args: ['-c', 'printf out; printf err >&2; exit 3'],
        cwd: '',
        env: {},
      },
      { stdin: { kind: 'shared' }, stdout: { kind: 'given', collector: stdout }, stderr: { kind: 'given', collector: stderr } },
    )
    replayed = { outcome, stdout: stdout.state(), stderr: stderr.state() }
  })

  it("the memory adapter replays a generated attached run's stdout and stderr into the given collectors and returns its ending", () => {
    expect(replayed).toStrictEqual({
      outcome: { kind: 'exited', exitCode: 3 },
      stdout: { written: ['b3V0'] },
      stderr: { written: ['ZXJy'] },
    })
  })
})
