import type { Duration, Instant, MonotonicTime } from '../types'

const LONGEST_TIMER = 2_147_483_647

const EARLY_FIRE_SLACK = 1

export interface Reading {
  readonly wall: Instant
  readonly monotonic: MonotonicTime
}

export interface Deadline {
  readonly monotonic: MonotonicTime
  readonly wall: Instant
  readonly lastWall: Instant
  readonly wallCounts: boolean
}

export type Step = { readonly kind: 'resolved' } | { readonly kind: 'timer'; readonly ms: number; readonly deadline: Deadline }

export const deadlineOf = (reading: Reading, duration: Duration): Deadline => ({
  monotonic: reading.monotonic + duration,
  wall: reading.wall + duration,
  lastWall: reading.wall,
  wallCounts: true,
})

export const firstTimerOf = (duration: Duration): number => Math.min(duration, LONGEST_TIMER)

export const nextStepOf = (deadline: Deadline, reading: Reading): Step => {
  const wallCounts = deadline.wallCounts && reading.wall >= deadline.lastWall
  const remaining = Math.max(deadline.monotonic - reading.monotonic, wallCounts ? deadline.wall - reading.wall : 0)
  if (remaining <= 0) return { kind: 'resolved' }
  return {
    kind: 'timer',
    ms: Math.min(Math.ceil(remaining) + EARLY_FIRE_SLACK, LONGEST_TIMER),
    deadline: { monotonic: deadline.monotonic, wall: deadline.wall, lastWall: reading.wall, wallCounts },
  }
}
