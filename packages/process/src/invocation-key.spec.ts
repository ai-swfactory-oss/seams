import { describe, expect, it } from 'vitest'

import { invocationKey } from './invocation-key'

describe('the key of an invocation', () => {
  it('invocations whose args differ only in where they split give different keys', () => {
    expect(
      invocationKey({
        program: { package: 'p', version: '1' },
        args: ['a b', 'c'],
        cwd: '',
        env: {},
        input: { entries: [] },
        stdin: '',
        timeLimitMs: 30000,
      }),
    ).toBe('1:p1:11:23:a b1:c0:1:01:00:5:30000')
  })

  it('the same words split after the first one give the other key', () => {
    expect(
      invocationKey({
        program: { package: 'p', version: '1' },
        args: ['a', 'b c'],
        cwd: '',
        env: {},
        input: { entries: [] },
        stdin: '',
        timeLimitMs: 30000,
      }),
    ).toBe('1:p1:11:21:a3:b c0:1:01:00:5:30000')
  })
})
