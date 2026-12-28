import { advance } from '../domain/duration'
import type { Clock, ClockState, Duration } from '../index'

export interface MemoryClock extends Clock {
  readonly state: () => ClockState
}

export const createMemoryClock = (initial: ClockState): MemoryClock => {
  let current: ClockState = { now: initial.now, monotonic: initial.monotonic }
  return {
    now: () => current.now,
    monotonic: () => current.monotonic,
    wait: (duration: Duration) => {
      current = advance(current, duration)
      return Promise.resolve()
    },
    state: () => ({ now: current.now, monotonic: current.monotonic }),
  }
}
