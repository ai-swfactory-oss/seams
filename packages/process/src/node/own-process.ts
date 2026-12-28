import process from 'node:process'

import type { OwnProcess } from '../types'

export const createNodeOwnProcess = (): OwnProcess => ({
  setExitCode: code => {
    process.exitCode = code
  },
})
