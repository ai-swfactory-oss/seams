import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('the time limit of an in-place run', () => {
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
