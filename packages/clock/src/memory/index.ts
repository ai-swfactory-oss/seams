import { advance } from '../domain/duration'
import type { Clock, ClockState, Duration, MonotonicTime, WaitOutcome } from '../index'

export interface MemoryClock extends Clock {
  readonly state: () => ClockState
  readonly advance: (duration: Duration) => ClockState
}

interface PendingWait {
  readonly deadline: MonotonicTime
  readonly elapse: () => void
}

export const createMemoryClock = (initial: ClockState): MemoryClock => {
  let current: ClockState = { now: initial.now, monotonic: initial.monotonic }
  let pending: readonly PendingWait[] = []
  const state = (): ClockState => ({ now: current.now, monotonic: current.monotonic })
  const move = (duration: Duration): void => {
    current = advance(current, duration)
    const reached = pending.filter(wait => wait.deadline <= current.monotonic)
    pending = pending.filter(wait => wait.deadline > current.monotonic)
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
