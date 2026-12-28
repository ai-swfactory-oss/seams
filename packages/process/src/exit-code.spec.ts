import { assert, beforeAll, describe, expect, it } from 'vitest'

import { EXIT_FAILURE, EXIT_SUCCESS, exitCodeOf } from './exit-code'
import { createMemoryOwnProcess, type MemoryOwnProcess } from './memory'

describe('an exit code', () => {
  it.each([[0], [1], [255]])('exitCodeOf accepts 0, 1 and 255: %s', value => {
    expect(exitCodeOf(value)).toStrictEqual({ ok: true, value })
  })

  it.each([[-1], [256], [1.5]])('exitCodeOf returns -1, 256 and 1.5 as invalid-exit-code: %s', value => {
    expect(exitCodeOf(value)).toStrictEqual({ ok: false, error: { kind: 'invalid-exit-code', value } })
  })

  it('EXIT_SUCCESS is the exit code 0', () => {
    expect(EXIT_SUCCESS).toBe(0)
  })

  it('EXIT_FAILURE is the exit code 1', () => {
    expect(EXIT_FAILURE).toBe(1)
  })
})

describe('exit codes given to a memory own process', () => {
  let recorded: MemoryOwnProcess

  beforeAll(() => {
    const two = exitCodeOf(2)
    assert(two.ok, '2 is refused as an exit code')
    recorded = createMemoryOwnProcess({ exitCodes: [] })
    recorded.setExitCode(two.value)
    recorded.setExitCode(EXIT_SUCCESS)
    recorded.setExitCode(two.value)
  })

  it('the memory own process records setExitCode calls 2, 0 and 2 in that order', () => {
    expect(recorded.state()).toStrictEqual({ exitCodes: [2, 0, 2] })
  })
})
