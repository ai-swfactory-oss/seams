import { beforeAll, describe, expect, it } from 'vitest'

import { createMemoryClock, type MemoryClock } from './index'

const START = 1_767_225_600_000

describe('a memory clock that has been read twice', () => {
  let clock: MemoryClock

  beforeAll(() => {
    clock = createMemoryClock({ now: START, monotonic: 0 })
    clock.now()
    clock.now()
  })

  it('the memory clock reads the instant it starts at, and reading it again does not move it', () => {
    expect(clock.now()).toBe(START)
  })
})
