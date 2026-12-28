import { assert, beforeAll, describe, expect, it } from 'vitest'

import type { Invocation, InvocationJson, ProcessEntryJson, ProcessState } from '../types'
import { createMemoryProcess, type MemoryProcess } from './index'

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
