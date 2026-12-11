import { describe, expect, it } from 'vitest'

import { nextStepOf } from '../src/domain/a-wait-steps-toward-its-deadline'

describe('a wait longer than the longest host timer resolves no earlier than its duration', () => {
  it('for wait(2^31), nextStepOf takes a 2^31-1 ms timer when the host fired the first timer after 1 ms, and a 3 ms timer when it fired 1 ms early', () => {
    expect([
      nextStepOf(
        { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_000, wallCounts: true },
        { wall: 1_767_225_600_001, monotonic: 1_001 },
      ),
      nextStepOf(
        { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_000, wallCounts: true },
        { wall: 1_769_373_083_646, monotonic: 2_147_484_646 },
      ),
    ]).toStrictEqual([
      {
        kind: 'timer',
        ms: 2_147_483_647,
        deadline: { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_001, wallCounts: true },
      },
      {
        kind: 'timer',
        ms: 3,
        deadline: { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_769_373_083_646, wallCounts: true },
      },
    ])
  })
})
