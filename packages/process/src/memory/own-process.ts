import type { OwnProcess, OwnProcessState } from '../types'

export interface MemoryOwnProcess extends OwnProcess {
  readonly state: () => OwnProcessState
}

export const createMemoryOwnProcess = (state: OwnProcessState): MemoryOwnProcess => {
  let current = state
  return {
    setExitCode: code => {
      current = { exitCodes: [...current.exitCodes, code] }
    },
    state: () => current,
  }
}
