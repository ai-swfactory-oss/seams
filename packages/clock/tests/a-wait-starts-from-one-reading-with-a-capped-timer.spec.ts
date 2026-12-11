import { describe, expect, it } from 'vitest'

import { deadlineOf, firstTimerOf } from '../src/domain/a-wait-steps-toward-its-deadline'

describe('a wait starts from one reading with a capped timer', () => {
  it('deadlineOf moves both readings by the duration, and firstTimerOf caps the first timer at 2^31-1 ms', () => {
    expect([
      deadlineOf({ wall: 1_767_225_600_000, monotonic: 1_000 }, 5),
      deadlineOf({ wall: 1_767_225_600_000, monotonic: 1_000 }, 2_147_483_648),
      firstTimerOf(0),
      firstTimerOf(5),
      firstTimerOf(2_147_483_647),
      firstTimerOf(2_147_483_648),
    ]).toStrictEqual([
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
      { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_000, wallCounts: true },
      0,
      5,
      2_147_483_647,
      2_147_483_647,
    ])
  })
})
