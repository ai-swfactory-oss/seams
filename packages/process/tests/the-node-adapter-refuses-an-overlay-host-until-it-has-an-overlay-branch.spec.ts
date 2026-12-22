import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('the node adapter on an overlay host', () => {
  it('a host whose capture is overlay is refused as unsupported-host naming the platform and nothing runs', () => {
    expect(generated.cases.filter(entry => entry.name === 'refuses-overlay-host')).toStrictEqual([
      {
        name: 'refuses-overlay-host',
        execution: {
          kind: 'not-started',
          reason: 'unsupported-host',
          message: 'the node adapter has no overlay branch yet, so it does not run on linux',
        },
        after: [{ path: 'run.sh', kind: 'file', text: "#!/bin/sh\nprintf 'x' > ran.txt\n", executable: true }],
      },
    ])
  })
})
