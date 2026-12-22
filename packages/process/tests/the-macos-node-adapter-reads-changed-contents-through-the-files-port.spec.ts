import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('changed contents on the macos node adapter', () => {
  it('the macos node adapter takes changed contents from the injected files snapshot', () => {
    expect(generated.cases.filter(entry => entry.name === 'files-port')).toStrictEqual([
      {
        name: 'files-port',
        execution: {
          kind: 'exited',
          exitCode: 0,
          stdout: '',
          stderr: '',
          changes: [{ kind: 'write', path: 'out.txt', content: 'ZnJvbSB0aGUgZmlsZXMgcG9ydA==', executable: false }],
        },
      },
    ])
  })
})
