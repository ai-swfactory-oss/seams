import { describe, expect, it } from 'vitest'

import { nextStepOf } from '../src/domain/a-wait-steps-toward-its-deadline'

describe('a wait whose wall clock is set back goes by monotonic time alone', () => {
  it('once now() reads earlier than at the previous step, nextStepOf ignores the wall deadline for the rest of the wait', () => {
    expect([
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
        { wall: 1_767_222_000_000, monotonic: 1_004 },
      ),
      nextStepOf(
        { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_222_000_000, wallCounts: false },
        { wall: 1_767_222_000_002, monotonic: 1_006 },
      ),
    ]).toStrictEqual([
      {
        kind: 'timer',
        ms: 2,
        deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_222_000_000, wallCounts: false },
      },
      { kind: 'resolved' },
    ])
  })
})
