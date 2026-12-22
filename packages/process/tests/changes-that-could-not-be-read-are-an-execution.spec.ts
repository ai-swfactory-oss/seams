import { match, pipe } from '@ai-swfactory-oss/fp'
import { describe, expect, it } from 'vitest'

import { type Invocation, invocationToJson, parseProcessState } from '../src/index'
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

describe('changes that could not be read after a run', () => {
  it('a run whose changed contents could not be read yields unread-changes with its ending and streams and round-trips through json', async () => {
    const replayed = await pipe(
      parseProcessState({
        entries: generated.cases
          .filter(entry => entry.name === 'unread-changes')
          .map(entry => ({ invocation: invocationToJson(INVOCATION), execution: entry.execution })),
      }),
      match({ ok: state => createMemoryProcess(state).execute(INVOCATION), err: refusal => Promise.resolve(refusal) }),
    )
    expect({ recorded: generated.cases.filter(entry => entry.name === 'unread-changes'), replayed }).toStrictEqual({
      recorded: [
        {
          name: 'unread-changes',
          execution: {
            kind: 'unread-changes',
            ending: { kind: 'exited', exitCode: 0 },
            stdout: '',
            stderr: '',
            failure: { kind: 'failed', reason: 'permission-denied' },
          },
        },
      ],
      replayed: {
        kind: 'unread-changes',
        ending: { kind: 'exited', exitCode: 0 },
        stdout: new Uint8Array(),
        stderr: new Uint8Array(),
        failure: { kind: 'failed', reason: 'permission-denied' },
      },
    })
  })
})
