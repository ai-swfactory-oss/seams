import { beforeAll, describe, expect, it } from 'vitest'

import { createMemoryOwnProcess, type MemoryOwnProcess } from './own-process'

describe('the memory own process', () => {
  let untouched: MemoryOwnProcess

  beforeAll(() => {
    untouched = createMemoryOwnProcess({ exitCodes: [] })
  })

  it('a memory own process with no setExitCode call reports no exit code', () => {
    expect(untouched.state()).toStrictEqual({ exitCodes: [] })
  })
})
