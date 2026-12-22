import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('the paths read through the files snapshot', () => {
  it('only the changed paths are read through the files snapshot, including a path that holds glob characters', () => {
    expect(generated.cases.filter(entry => entry.name === 'only-changed-paths')).toStrictEqual([
      {
        name: 'only-changed-paths',
        execution: {
          kind: 'exited',
          exitCode: 0,
          stdout: '',
          stderr: '',
          changes: [{ kind: 'write', path: 'a{1,2}.txt', content: 'ZnJvbSB0aGUgcG9ydA==', executable: false }],
        },
      },
    ])
  })
})
