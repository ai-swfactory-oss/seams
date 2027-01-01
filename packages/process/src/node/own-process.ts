import type { OwnProcess } from '../types'
import { endOwnProcessAs } from './end-own-process'

export const createNodeOwnProcess = (): OwnProcess => ({
  setExitCode: code => {
    process.exitCode = code
  },
  end: code => endOwnProcessAs({ kind: 'exited', exitCode: code }),
})
