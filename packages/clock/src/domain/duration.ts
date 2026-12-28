import type { ClockState, Duration } from '../types'

export const advance = (state: ClockState, duration: Duration): ClockState => ({
  now: state.now + duration,
  monotonic: state.monotonic + duration,
})
