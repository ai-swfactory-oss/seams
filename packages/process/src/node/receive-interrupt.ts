import { setImmediate, setTimeout } from 'node:timers'

import { fromThrowing } from '../domain/result'
import type { InterruptOutcome, InterruptSignal } from '../types'

const SAME_INTERRUPT_MS = 50

const receiveFailedBy = (caught: unknown): InterruptOutcome => {
  if (caught instanceof Error) return { kind: 'receive-failed', message: caught.message }
  return { kind: 'receive-failed', message: 'listening for a signal failed with a value that is not an Error' }
}

const afterThisRound = (stop: () => void): void => {
  const queued = fromThrowing((): void => {
    setImmediate(stop)
  }, receiveFailedBy)
  if (!queued.ok) stop()
}

const afterTheRepeats = (stop: () => void): void => {
  const timed = fromThrowing((): void => {
    setTimeout(stop, SAME_INTERRUPT_MS).unref()
  }, receiveFailedBy)
  if (!timed.ok) stop()
}

const sendAgain = (signal: InterruptSignal): void => {
  fromThrowing((): void => {
    process.kill(process.pid, signal)
  }, receiveFailedBy)
}

export const receiveInterrupt = (): Promise<InterruptOutcome> =>
  new Promise(resolve => {
    let first: InterruptSignal | 'none' = 'none'
    const stopListeningFor = (signal: InterruptSignal): void => {
      fromThrowing((): void => {
        process.off(signal, listeners[signal])
      }, receiveFailedBy)
    }
    const receive = (signal: InterruptSignal, other: InterruptSignal): void => {
      if (first === signal) return
      if (first === other) {
        stopListeningFor(signal)
        sendAgain(signal)
        return
      }
      first = signal
      resolve({ kind: 'received', signal })
      afterThisRound(() => {
        stopListeningFor(other)
      })
      afterTheRepeats(() => {
        stopListeningFor(signal)
      })
    }
    const listeners: Readonly<Record<InterruptSignal, () => void>> = {
      SIGINT: () => {
        receive('SIGINT', 'SIGTERM')
      },
      SIGTERM: () => {
        receive('SIGTERM', 'SIGINT')
      },
    }
    const listening = fromThrowing((): void => {
      process.on('SIGINT', listeners.SIGINT)
      process.on('SIGTERM', listeners.SIGTERM)
    }, receiveFailedBy)
    if (!listening.ok) {
      stopListeningFor('SIGINT')
      stopListeningFor('SIGTERM')
      resolve(listening.error)
    }
  })
