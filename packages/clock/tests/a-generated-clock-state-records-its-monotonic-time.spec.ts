import { describe, expect, it } from 'vitest'

import { generateClockState } from '../src/generate/index'
import { createMemoryClock } from '../src/memory/index'

const start = 1_767_225_600_000

describe('a generated clock state records its monotonic time', () => {
  it("generateClockState records the clock's monotonic() beside its now()", async () => {
    const ports = { clock: createMemoryClock({ now: start, monotonic: 1_000 }) }

    const before = generateClockState({ ports })
    await ports.clock.wait(5)
    const after = generateClockState({ ports })

    expect([before, after]).toStrictEqual([
      { now: start, monotonic: 1_000 },
      { now: start + 5, monotonic: 1_005 },
    ])
  })
})
