import type { OwnProcess } from '../types'
import { endOwnProcessAs } from './end-own-process'
import { receiveInterrupt } from './receive-interrupt'

export const createNodeOwnProcess = (): OwnProcess => ({
  setExitCode: code => {
    process.exitCode = code
  },
  end: code => endOwnProcessAs({ kind: 'exited', exitCode: code }),
  receiveInterrupt: () => receiveInterrupt(),
  endBySignal: signal => endOwnProcessAs({ kind: 'signalled', signal }),
})
