import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('a same-size change within the mtime granularity', () => {
  it('a change of the same size within the mtime granularity is not reported', () => {
    expect(generated.cases.filter(entry => entry.name === 'mtime-granularity')).toStrictEqual([
      {
        name: 'mtime-granularity',
        execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [] },
        after: [
          { path: 'data.txt', kind: 'file', text: 'b', executable: false },
          { path: 'ref.txt', kind: 'file', text: 'r', executable: false },
          {
            path: 'run.sh',
            kind: 'file',
            text: "#!/bin/sh\nprintf 'b' > data.txt\n/usr/bin/touch -r ref.txt data.txt\n",
            executable: true,
          },
        ],
      },
    ])
  })
})
