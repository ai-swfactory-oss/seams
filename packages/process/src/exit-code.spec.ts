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
})

describe('exit codes given to a memory own process', () => {
  let recorded: MemoryOwnProcess
  let ended: MemoryOwnProcess

  beforeAll(async () => {
    const two = exitCodeOf(2)
    assert(two.ok, '2 is refused as an exit code')
    recorded = createMemoryOwnProcess({
      exitCodes: [],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
    recorded.setExitCode(two.value)
    recorded.setExitCode(EXIT_SUCCESS)
    recorded.setExitCode(EXIT_FAILURE)
    ended = createMemoryOwnProcess({
      exitCodes: [EXIT_SUCCESS],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
    await ended.end(EXIT_FAILURE)
  })

  it('the memory own process records setExitCode calls 2, 0 and 1 in that order', () => {
    expect(recorded.state()).toStrictEqual({
      exitCodes: [2, 0, 1],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
  })

  it('ending a memory own process records the code in its state and leaves the exit codes as they were', () => {
    expect(ended.state()).toStrictEqual({
      exitCodes: [0],
      endCodes: [1],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
  })
})
