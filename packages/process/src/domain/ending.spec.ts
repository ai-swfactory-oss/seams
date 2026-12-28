import { describe, expect, it } from 'vitest'

import { endingAfterLimit } from './ending'

describe('the ending after a time limit', () => {
  it("a run whose time limit fires after the process exited ends exited with the process's exit code", () => {
    expect(endingAfterLimit({ kind: 'timed-out' }, { kind: 'exited', exitCode: 3 })).toStrictEqual({ kind: 'exited', exitCode: 3 })
  })

  it('a run whose time limit fires while the process is running ends timed-out', () => {
    expect(endingAfterLimit({ kind: 'timed-out' }, { kind: 'running' })).toStrictEqual({ kind: 'timed-out' })
  })

  it('a run that exited before its time limit ends exited with its exit code', () => {
    expect(endingAfterLimit({ kind: 'exited', exitCode: 0 }, { kind: 'exited', exitCode: 0 })).toStrictEqual({
      kind: 'exited',
      exitCode: 0,
    })
  })
})
