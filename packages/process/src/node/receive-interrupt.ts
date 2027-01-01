import { setTimeout } from 'node:timers'

import { fromThrowing } from '../domain/result'
import type { InterruptOutcome, InterruptSignal } from '../types'

const SAME_INTERRUPT_MS = 50

const receiveFailedBy = (caught: unknown): InterruptOutcome => {
  if (caught instanceof Error) return { kind: 'receive-failed', message: caught.message }
  return { kind: 'receive-failed', message: 'listening for a signal failed with a value that is not an Error' }
}

const signalOf = (arrived: readonly InterruptSignal[]): InterruptSignal => (arrived.includes('SIGTERM') ? 'SIGTERM' : 'SIGINT')

export const receiveInterrupt = (): Promise<InterruptOutcome> =>
  new Promise(resolve => {
    const arrived: InterruptSignal[] = []
    const answer = (outcome: InterruptOutcome): void => {
      const stopped = fromThrowing((): void => {
        process.off('SIGINT', onInterrupt)
        process.off('SIGTERM', onTerminate)
      }, receiveFailedBy)
      resolve(stopped.ok ? outcome : stopped.error)
    }
    const receive = (signal: InterruptSignal): void => {
      arrived.push(signal)
      if (arrived.length > 1) return
      const timed = fromThrowing((): void => {
        setTimeout(() => {
          answer({ kind: 'received', signal: signalOf(arrived) })
        }, SAME_INTERRUPT_MS)
      }, receiveFailedBy)
      if (!timed.ok) answer(timed.error)
    }
    const onInterrupt = (): void => {
      receive('SIGINT')
    }
    const onTerminate = (): void => {
      receive('SIGTERM')
    }
    const listening = fromThrowing((): void => {
      process.on('SIGINT', onInterrupt)
      process.on('SIGTERM', onTerminate)
    }, receiveFailedBy)
    if (!listening.ok) answer(listening.error)
  })
