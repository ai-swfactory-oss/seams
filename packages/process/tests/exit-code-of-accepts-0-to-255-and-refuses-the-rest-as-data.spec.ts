import { describe, expect, it } from 'vitest'

import { EXIT_FAILURE, EXIT_SUCCESS, exitCodeOf } from '../src/index'

describe('an exit code', () => {
  it('exitCodeOf accepts 0, 1 and 255 and returns -1, 256, 1.5, NaN and Infinity as invalid-exit-code', () => {
    expect([0, 1, 255].map(exitCodeOf)).toStrictEqual([
      { kind: 'exit-code', exitCode: 0 },
      { kind: 'exit-code', exitCode: 1 },
      { kind: 'exit-code', exitCode: 255 },
    ])
    expect([-1, 256, 1.5, Number.NaN, Number.POSITIVE_INFINITY].map(exitCodeOf)).toStrictEqual([
      { kind: 'invalid-exit-code', value: -1 },
      { kind: 'invalid-exit-code', value: 256 },
      { kind: 'invalid-exit-code', value: 1.5 },
      { kind: 'invalid-exit-code', value: Number.NaN },
      { kind: 'invalid-exit-code', value: Number.POSITIVE_INFINITY },
    ])
  })

  it('EXIT_SUCCESS equals the exit code exitCodeOf mints from 0 and EXIT_FAILURE the one it mints from 1', () => {
    expect([exitCodeOf(0), exitCodeOf(1)]).toStrictEqual([
      { kind: 'exit-code', exitCode: EXIT_SUCCESS },
      { kind: 'exit-code', exitCode: EXIT_FAILURE },
    ])
  })
})
