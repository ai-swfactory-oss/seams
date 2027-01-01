import type { Deadline, Reading } from '../domain/a-wait-steps-toward-its-deadline'
import { deadlineOf, firstTimerOf, nextStepOf } from '../domain/a-wait-steps-toward-its-deadline'
import { fromThrowing } from '../domain/result'
import type { Clock, Duration, WaitOutcome } from '../index'

const timer = (ms: number): Promise<void> =>
  new Promise<void>(resolve => {
    setTimeout(resolve, ms)
  })

const read = (): Reading => ({ wall: Date.now(), monotonic: performance.now() })

const waitOut = (deadline: Deadline): Promise<void> => {
  const step = nextStepOf(deadline, read())
  return step.kind === 'resolved' ? Promise.resolve() : timer(step.ms).then(() => waitOut(step.deadline))
}

const sleep = (duration: Duration): Promise<void> => {
  const deadline = deadlineOf(read(), duration)
  return timer(firstTimerOf(duration)).then(() => waitOut(deadline))
}

const elapsed = (): WaitOutcome => ({ kind: 'elapsed' })

const abortableSleep = (duration: Duration, signal: AbortSignal): Promise<WaitOutcome> =>
  new Promise<WaitOutcome>(resolve => {
    if (signal.aborted) {
      resolve({ kind: 'aborted' })
      return
    }
    const timerToward = (deadline: Deadline, ms: number): NodeJS.Timeout =>
      setTimeout(() => {
        const step = nextStepOf(deadline, read())
        if (step.kind === 'timer') {
          running = timerToward(step.deadline, step.ms)
          return
        }
        const unwatched = fromThrowing((): WaitOutcome => {
          signal.removeEventListener('abort', abort)
          return elapsed()
        }, elapsed)
        resolve(unwatched.ok ? unwatched.value : unwatched.error)
      }, ms)
    const abort = (): void => {
      clearTimeout(running)
      resolve({ kind: 'aborted' })
    }
    let running = timerToward(deadlineOf(read(), duration), firstTimerOf(duration))
    fromThrowing((): void => {
      signal.addEventListener('abort', abort, { once: true })
    }, elapsed)
  })

export const createStandardClock = (): Clock => ({
  now: () => Date.now(),
  monotonic: () => performance.now(),
  wait: sleep,
  abortableWait: (duration, { signal }) => abortableSleep(duration, signal),
})
