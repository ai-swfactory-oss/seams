import { describe, expect, it } from 'vitest'

import type { Invocation, ProcessState } from '../src/index'
import { createMemoryProcess } from '../src/memory/index'
import generated from './generated/node-results.json'

const INVOCATION: Invocation = {
  program: { package: 'run', version: '1.0.0' },
  location: 'run.sh',
  args: [],
  cwd: '',
  env: {},
  input: { entries: [] },
  stdin: new Uint8Array(),
  timeLimitMs: 10000,
}

const STATE: ProcessState = {
  entries: [
    {
      invocation: {
        program: { package: 'run', version: '1.0.0' },
        args: [],
        cwd: '',
        env: {},
        input: { entries: [] },
        stdin: '',
        timeLimitMs: 10000,
      },
      execution: { kind: 'exited', exitCode: 0, stdout: 'aGk=', stderr: '', changes: [] },
    },
  ],
}

describe('the same invocation on the macos node adapter and on memory', () => {
  it('the same invocation gives the same kind of result on the macos node adapter as on the memory adapter', async () => {
    expect({
      recorded: generated.cases.filter(entry => entry.name === 'same-as-memory'),
      onMemory: await createMemoryProcess(STATE).execute(INVOCATION),
    }).toStrictEqual({
      recorded: [{ name: 'same-as-memory', execution: { kind: 'exited', exitCode: 0, stdout: 'aGk=', stderr: '', changes: [] } }],
      onMemory: { kind: 'exited', exitCode: 0, stdout: new TextEncoder().encode('hi'), stderr: new Uint8Array(), changes: [] },
    })
  })
})
