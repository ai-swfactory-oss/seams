import { describe, expect, it } from 'vitest'

import { endingAfterLimit } from '../src/domain/ending'

describe('the ending after a time limit', () => {
  it("a run whose time limit fires after the process exited ends exited with the process's exit code", () => {
    expect({
      firedAfterExit: endingAfterLimit({ kind: 'timed-out' }, { kind: 'exited', exitCode: 3 }),
      stillRunning: endingAfterLimit({ kind: 'timed-out' }, { kind: 'running' }),
      exitedFirst: endingAfterLimit({ kind: 'exited', exitCode: 0 }, { kind: 'exited', exitCode: 0 }),
    }).toStrictEqual({
      firedAfterExit: { kind: 'exited', exitCode: 3 },
      stillRunning: { kind: 'timed-out' },
      exitedFirst: { kind: 'exited', exitCode: 0 },
    })
  })
})
