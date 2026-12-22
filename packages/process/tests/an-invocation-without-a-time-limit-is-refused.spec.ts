import { err } from '@ai-swfactory-oss/fp'
import { describe, expect, it } from 'vitest'

import { parseProcessState } from '../src/index'
import { LINT_ENTRY } from './fixtures'

const STATE = {
  entries: [
    {
      invocation: {
        program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
        args: ['-f', 'parsable', 'a.yaml'],
        cwd: '',
        env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
        input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false }] },
        stdin: '',
      },
      execution: LINT_ENTRY.execution,
    },
  ],
}

describe('an invocation without a time limit', () => {
  it('an invocation without a time limit is refused as data naming the missing field', () => {
    expect(parseProcessState(STATE)).toStrictEqual(err({ kind: 'missing-field', entry: 0, field: 'timeLimitMs' }))
  })
})
