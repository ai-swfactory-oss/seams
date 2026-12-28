import { beforeAll, describe, expect, it } from 'vitest'

import generated from '../../tests/generated/own-exit-codes.json'
import { createMemoryOwnProcess, type MemoryOwnProcess } from './own-process'

describe('the memory own process', () => {
  let untouched: MemoryOwnProcess

  beforeAll(() => {
    untouched = createMemoryOwnProcess({ exitCodes: [] })
  })

  it('a memory own process with no setExitCode call reports no exit code', () => {
    expect(untouched.state()).toStrictEqual({ exitCodes: [] })
  })

  it("the memory own process's setExitCode leaves process.exitCode unchanged", () => {
    expect(generated.cases.filter(entry => entry.name === 'memory-leaves-the-host-alone')).toStrictEqual([
      { name: 'memory-leaves-the-host-alone', stdout: 'unchanged: true\n', exitCode: 0, signal: null },
    ])
  })
})
