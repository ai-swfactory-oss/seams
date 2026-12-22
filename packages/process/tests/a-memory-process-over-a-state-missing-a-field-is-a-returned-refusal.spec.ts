import { err, map, pipe } from '@ai-swfactory-oss/fp'
import { describe, expect, it } from 'vitest'

import { parseProcessState } from '../src/index'
import { createMemoryProcess } from '../src/memory/index'
import { LINT_ENTRY } from './fixtures'

const STATE = {
  entries: [
    LINT_ENTRY,
    {
      invocation: {
        program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
        args: ['-f', 'parsable', 'b.yaml'],
        cwd: '',
        env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
        input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false }] },
        timeLimitMs: 30000,
      },
      execution: LINT_ENTRY.execution,
    },
  ],
}

describe('a memory process over a state missing a field', () => {
  it('unknown state whose invocation lacks stdin parses to err naming the entry and the field and maps to no memory process', () => {
    expect(pipe(parseProcessState(STATE), map(createMemoryProcess))).toStrictEqual(err({ kind: 'missing-field', entry: 1, field: 'stdin' }))
  })
})
