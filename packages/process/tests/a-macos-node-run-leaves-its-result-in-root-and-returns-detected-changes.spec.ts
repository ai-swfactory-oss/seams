import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('a macos node run', () => {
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
})
