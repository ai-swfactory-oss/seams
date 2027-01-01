import type { OwnProcess, OwnProcessState } from '../types'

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
    state: () => current,
  }
}
