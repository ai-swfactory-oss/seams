import type { InterruptOutcome, OwnProcess, OwnProcessState } from '../types'

export interface MemoryOwnProcess extends OwnProcess {
  readonly state: () => OwnProcessState
}

export const createMemoryOwnProcess = (state: OwnProcessState): MemoryOwnProcess => {
  let current = state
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
        for (const signal of current.interrupts.slice(0, 1)) {
          current = { ...current, interrupts: current.interrupts.slice(1) }
          resolve({ kind: 'received', signal })
        }
      }),
    endBySignal: signal => {
      current = { ...current, endSignals: [...current.endSignals, signal] }
      return Promise.resolve(current.endFailed)
    },
    state: () => current,
  }
}
