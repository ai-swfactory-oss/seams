import { describe, expect, it } from 'vitest'

import type { OwnProcess } from '../src/index'
import { EXIT_FAILURE, exitCodeOf } from '../src/index'
import { createMemoryOwnProcess, createMemoryProcess } from '../src/memory/index'
import { LINT, LINT_ENTRY } from './fixtures'
import generated from './generated/own-exit-codes.json'

const setAll = (own: OwnProcess, values: readonly number[]): void => {
  for (const value of values) {
    const checked = exitCodeOf(value)
    if (checked.kind === 'exit-code') own.setExitCode(checked.exitCode)
  }
}

describe('the memory own process', () => {
  it('the memory own process records setExitCode calls 2, 0 and 2 in that order', () => {
    const own = createMemoryOwnProcess({ exitCodes: [] })

    setAll(own, [2, 0, 2])

    expect(own.state()).toStrictEqual({ exitCodes: [2, 0, 2] })
  })

  it('a memory own process with no setExitCode call reports no exit code', () => {
    expect(createMemoryOwnProcess({ exitCodes: [] }).state()).toStrictEqual({ exitCodes: [] })
  })

  it("the memory own process's setExitCode leaves process.exitCode unchanged", () => {
    expect(generated.cases.filter(entry => entry.name === 'memory-leaves-the-host-alone')).toStrictEqual([
      { name: 'memory-leaves-the-host-alone', stdout: 'unchanged: true\n', exitCode: 0, signal: null },
    ])
  })

  it('the memory process still answers execute from its entries after a memory own process records an exit code', async () => {
    const memory = createMemoryProcess({ entries: [LINT_ENTRY] })

    createMemoryOwnProcess({ exitCodes: [] }).setExitCode(EXIT_FAILURE)

    expect(await memory.execute(LINT)).toStrictEqual({
      kind: 'exited',
      exitCode: 0,
      stdout: new Uint8Array(),
      stderr: new Uint8Array(),
      changes: [],
    })
  })
})
