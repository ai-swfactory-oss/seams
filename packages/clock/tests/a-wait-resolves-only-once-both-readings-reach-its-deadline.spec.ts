import { describe, expect, it } from 'vitest'

import { nextStepOf } from '../src/domain/a-wait-steps-toward-its-deadline'

describe('a wait resolves only once both readings reach its deadline', () => {
  it('nextStepOf takes a timer while now() is short of the deadline, even when monotonic() has reached it, and resolves once both have reached it', () => {
    expect([
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
        { wall: 1_767_225_600_004, monotonic: 1_005 },
      ),
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_004, wallCounts: true },
        { wall: 1_767_225_600_005, monotonic: 1_006 },
      ),
    ]).toStrictEqual([
      {
        kind: 'timer',
        ms: 2,
        deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_004, wallCounts: true },
      },
      { kind: 'resolved' },
    ])
  })

  it('nextStepOf takes a timer while monotonic() is short of the deadline, even when now() has reached it, rounding the remainder up and adding 1 ms', () => {
    expect([
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
        { wall: 1_767_225_600_005, monotonic: 1_003.5 },
      ),
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_005, wallCounts: true },
        { wall: 1_767_225_600_008, monotonic: 1_005 },
      ),
    ]).toStrictEqual([
      {
        kind: 'timer',
        ms: 3,
        deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_005, wallCounts: true },
      },
      { kind: 'resolved' },
    ])
  })
})
