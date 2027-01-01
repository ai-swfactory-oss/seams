import { beforeAll, describe, expect, it } from 'vitest'

import type { OwnProcessState } from '../types'
import { createMemoryOwnProcess, type MemoryOwnProcess } from './own-process'

const UNTOUCHED: OwnProcessState = {
  exitCodes: [],
  endCodes: [],
  endFailed: { kind: 'end-failed', message: 'this process still runs' },
}

describe('the memory own process', () => {
  let untouched: MemoryOwnProcess

  beforeAll(() => {
    untouched = createMemoryOwnProcess(UNTOUCHED)
  })

  it('a memory own process with no setExitCode call reports no exit code', () => {
    expect(untouched.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
    })
  })
})
