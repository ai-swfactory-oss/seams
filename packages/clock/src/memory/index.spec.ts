import { beforeAll, describe, expect, it } from 'vitest'

import { createMemoryClock, type MemoryClock } from './index'

const START = 1_767_225_600_000

describe('a memory clock that has been read once', () => {
  let clock: MemoryClock

  beforeAll(() => {
    clock = createMemoryClock({ now: START, monotonic: 0, pending: [] })
    clock.now()
  })

  it('the memory clock reads the instant it starts at, and reading it again does not move it', () => {
    expect(clock.now()).toBe(START)
  })
})

describe('a memory clock created with pending waits', () => {
  let clock: MemoryClock

  beforeAll(() => {
    clock = createMemoryClock({ now: START, monotonic: 10, pending: [30, 10, 20, 5, 20] })
  })

  it('a memory clock created with pending waits lists those it has not reached, by end time', () => {
    expect(clock.state()).toStrictEqual({ now: 1_767_225_600_000, monotonic: 10, pending: [20, 20, 30] })
  })
})
