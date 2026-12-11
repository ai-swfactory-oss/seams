import type { Deadline, Reading } from '../domain/a-wait-steps-toward-its-deadline'
import { deadlineOf, firstTimerOf, nextStepOf } from '../domain/a-wait-steps-toward-its-deadline'
import { durationRefusal } from '../domain/duration'
import type { Clock, Duration } from '../index'

export { InvalidDurationError } from '../domain/duration'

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

export const createStandardClock = (): Clock => ({
  now: () => Date.now(),
  monotonic: () => performance.now(),
  wait: (duration: Duration) => {
    const refusal = durationRefusal(duration)
    return refusal === null ? sleep(duration) : Promise.reject(refusal)
  },
})
