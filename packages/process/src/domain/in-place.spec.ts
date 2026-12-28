import { describe, expect, it } from 'vitest'

import generated from '../../tests/generated/node-results.json'

describe('the changes of a recorded in-place run', () => {
  it('after a run on macos root holds the result and the detected changes are returned as data', () => {
    expect(generated.cases.filter(entry => entry.name === 'result-in-root')).toStrictEqual([
      {
        name: 'result-in-root',
        execution: {
          kind: 'exited',
          exitCode: 0,
          stdout: '',
          stderr: '',
          changes: [
            { kind: 'mkdir', path: 'sub' },
            { kind: 'write', path: 'out.txt', content: 'aGkK', executable: false },
          ],
        },
        after: [
          { path: 'out.txt', kind: 'file', text: 'hi\n', executable: false },
          { path: 'run.sh', kind: 'file', text: "#!/bin/sh\nprintf 'hi\\n' > out.txt\n/bin/mkdir sub\n", executable: true },
          { path: 'sub', kind: 'directory' },
        ],
      },
    ])
  })

  it('a failed run leaves its partial writes in root and returns its outcome as data', () => {
    expect(generated.cases.filter(entry => entry.name === 'failed-run')).toStrictEqual([
      {
        name: 'failed-run',
        execution: {
          kind: 'exited',
          exitCode: 3,
          stdout: '',
          stderr: '',
          changes: [{ kind: 'write', path: 'partial.txt', content: 'cGFydA==', executable: false }],
        },
        after: [
          { path: 'partial.txt', kind: 'file', text: 'part', executable: false },
          { path: 'run.sh', kind: 'file', text: "#!/bin/sh\nprintf 'part' > partial.txt\nexit 3\n", executable: true },
        ],
      },
    ])
  })

  it('a run whose changed contents could not be read yields unread-changes with its ending and streams', () => {
    expect(generated.cases.filter(entry => entry.name === 'unread-changes')).toStrictEqual([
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
    ])
  })

  it('an in-place run ends timed-out at its time limit and the processes it started are ended with it', () => {
    expect(generated.cases.filter(entry => entry.name === 'time-limit')).toStrictEqual([
      {
        name: 'time-limit',
        execution: { kind: 'timed-out', stdout: '', stderr: '', changes: [] },
        after: [
          {
            path: 'run.sh',
            kind: 'file',
            text: "#!/bin/sh\n( /bin/sleep 1; printf 'late' > late.txt ) &\n/bin/sleep 30\n",
            executable: true,
          },
        ],
      },
    ])
  })
})
