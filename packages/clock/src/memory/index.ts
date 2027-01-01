import { advance } from '../domain/duration'
import type { Clock, ClockState, Duration, MonotonicTime, WaitOutcome } from '../index'

export interface MemoryClockState extends ClockState {
  readonly pending: readonly MonotonicTime[]
}

export interface MemoryClock extends Clock {
  readonly state: () => MemoryClockState
  readonly advance: (duration: Duration) => MemoryClockState
}

interface PendingWait {
  readonly deadline: MonotonicTime
  readonly elapse: () => void
}

export const createMemoryClock = (initial: MemoryClockState): MemoryClock => {
  let current: ClockState = { now: initial.now, monotonic: initial.monotonic }
  let pending: readonly PendingWait[] = []
  let withoutCaller: readonly MonotonicTime[] = initial.pending.filter(deadline => deadline > initial.monotonic)
  const state = (): MemoryClockState => ({
    now: current.now,
    monotonic: current.monotonic,
    pending: [...withoutCaller, ...pending.map(wait => wait.deadline)].sort((one, other) => one - other),
  })
  const move = (duration: Duration): void => {
    current = advance(current, duration)
    const reached = pending.filter(wait => wait.deadline <= current.monotonic)
    pending = pending.filter(wait => wait.deadline > current.monotonic)
    withoutCaller = withoutCaller.filter(deadline => deadline > current.monotonic)
    for (const wait of reached.sort((one, other) => one.deadline - other.deadline)) wait.elapse()
  }
  return {
    now: () => current.now,
    monotonic: () => current.monotonic,
    wait: (duration: Duration) => {
      move(duration)
      return Promise.resolve()
    },
    abortableWait: (duration, { signal }) =>
      new Promise<WaitOutcome>(resolve => {
        const deadline = current.monotonic + duration
        if (signal.aborted) {
          resolve({ kind: 'aborted' })
          return
        }
        if (deadline <= current.monotonic) {
          resolve({ kind: 'elapsed' })
          return
        }
        const abort = (): void => {
          pending = pending.filter(held => held !== wait)
          resolve({ kind: 'aborted' })
        }
        const wait: PendingWait = {
          deadline,
          elapse: () => {
            signal.removeEventListener('abort', abort)
            resolve({ kind: 'elapsed' })
          },
        }
        signal.addEventListener('abort', abort, { once: true })
        pending = [...pending, wait]
      }),
    advance: (duration: Duration) => {
      move(duration)
      return state()
    },
    state,
  }
}
