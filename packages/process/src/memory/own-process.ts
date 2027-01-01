import type { InterruptOutcome, InterruptSignal, OwnProcess, OwnProcessState } from '../types'

export type InterruptDelivery = { readonly kind: 'answered' } | { readonly kind: 'none-waiting' }

export interface MemoryOwnProcess extends OwnProcess {
  readonly interrupt: (signal: InterruptSignal) => InterruptDelivery
  readonly state: () => OwnProcessState
}

export const createMemoryOwnProcess = (state: OwnProcessState): MemoryOwnProcess => {
  let current = state
  let waiting: readonly ((outcome: InterruptOutcome) => void)[] = []
  return {
    setExitCode: code => {
      current = { ...current, exitCodes: [...current.exitCodes, code] }
    },
    end: code => {
      current = { ...current, endCodes: [...current.endCodes, code] }
      return Promise.resolve(current.endFailed)
    },
    receiveInterrupt: () =>
      new Promise<InterruptOutcome>(resolve => {
        const next = current.interrupts.slice(0, 1)
        if (next.length === 0) waiting = [...waiting, resolve]
        for (const signal of next) {
          current = { ...current, interrupts: current.interrupts.slice(1) }
          resolve({ kind: 'received', signal })
        }
      }),
    interrupt: signal => {
      if (waiting.length === 0) return { kind: 'none-waiting' }
      const answered = waiting
      waiting = []
      for (const answer of answered) answer({ kind: 'received', signal })
      return { kind: 'answered' }
    },
    endBySignal: signal => {
      current = { ...current, endSignals: [...current.endSignals, signal] }
      return Promise.resolve(current.endFailed)
    },
    state: () => current,
  }
}
