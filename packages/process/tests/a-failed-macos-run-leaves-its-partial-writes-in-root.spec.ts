import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('a failed macos run', () => {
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
})
