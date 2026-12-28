import { expect, it } from 'vitest'

import { nextStepOf } from './a-wait-steps-toward-its-deadline'

it('for wait(2^31), nextStepOf takes a 2^31-1 ms timer when the host fired the first timer after 1 ms', () => {
  expect(
    nextStepOf(
      { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_000, wallCounts: true },
      { wall: 1_767_225_600_001, monotonic: 1_001 },
    ),
  ).toEqual({
    kind: 'timer',
    ms: 2_147_483_647,
    deadline: { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_001, wallCounts: true },
  })
})

it('for wait(2^31), nextStepOf takes a 3 ms timer when the host fired the first timer 1 ms early', () => {
  expect(
    nextStepOf(
      { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_767_225_600_000, wallCounts: true },
      { wall: 1_769_373_083_646, monotonic: 2_147_484_646 },
    ),
  ).toEqual({
    kind: 'timer',
    ms: 3,
    deadline: { monotonic: 2_147_484_648, wall: 1_769_373_083_648, lastWall: 1_769_373_083_646, wallCounts: true },
  })
})

it('nextStepOf takes a timer while now() is short of the deadline, even when monotonic() has reached it', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
      { wall: 1_767_225_600_004, monotonic: 1_005 },
    ),
  ).toEqual({
    kind: 'timer',
    ms: 2,
    deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_004, wallCounts: true },
  })
})

it('nextStepOf resolves when now() has just reached the deadline and monotonic() is past it', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_004, wallCounts: true },
      { wall: 1_767_225_600_005, monotonic: 1_006 },
    ),
  ).toEqual({ kind: 'resolved' })
})

it('nextStepOf takes a timer while monotonic() is short of the deadline, even when now() has reached it, rounding the remainder up and adding 1 ms', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
      { wall: 1_767_225_600_005, monotonic: 1_003.5 },
    ),
  ).toEqual({
    kind: 'timer',
    ms: 3,
    deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_005, wallCounts: true },
  })
})

it('nextStepOf resolves when monotonic() has just reached the deadline and now() is past it', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_005, wallCounts: true },
      { wall: 1_767_225_600_008, monotonic: 1_005 },
    ),
  ).toEqual({ kind: 'resolved' })
})

it('once now() reads earlier than at the previous step, nextStepOf ignores the wall deadline', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_225_600_000, wallCounts: true },
      { wall: 1_767_222_000_000, monotonic: 1_004 },
    ),
  ).toEqual({
    kind: 'timer',
    ms: 2,
    deadline: { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_222_000_000, wallCounts: false },
  })
})

it('a wall deadline that is ignored once stays ignored for the rest of the wait', () => {
  expect(
    nextStepOf(
      { monotonic: 1_005, wall: 1_767_225_600_005, lastWall: 1_767_222_000_000, wallCounts: false },
      { wall: 1_767_222_000_002, monotonic: 1_006 },
    ),
  ).toEqual({ kind: 'resolved' })
})
