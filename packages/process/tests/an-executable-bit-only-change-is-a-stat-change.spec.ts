import { describe, expect, it } from 'vitest'

import { diffWalks, type StatEntry } from '../src/domain/in-place'
import type { ProcessState } from '../src/index'
import { createMemoryProcess } from '../src/memory/index'
import { LINT, LINT_ENTRY } from './fixtures'

const BEFORE: readonly StatEntry[] = [{ path: 'tool.sh', kind: 'file', size: 12, mtimeMs: 1700000000000, executable: false }]

const AFTER: readonly StatEntry[] = [{ path: 'tool.sh', kind: 'file', size: 12, mtimeMs: 1700000000000, executable: true }]

const STATE: ProcessState = {
  entries: [
    {
      invocation: LINT_ENTRY.invocation,
      execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [{ kind: 'stat', path: 'tool.sh', executable: true }] },
    },
  ],
}

describe('an executable-bit-only change', () => {
  it('a change that only flips the executable bit is reported as a stat change and round-trips through json', async () => {
    expect({ detected: diffWalks(BEFORE, AFTER), replayed: await createMemoryProcess(STATE).execute(LINT) }).toStrictEqual({
      detected: { changes: [{ kind: 'stat', path: 'tool.sh', executable: true }], contentPaths: [] },
      replayed: {
        kind: 'exited',
        exitCode: 0,
        stdout: new Uint8Array(),
        stderr: new Uint8Array(),
        changes: [{ kind: 'stat', path: 'tool.sh', executable: true }],
      },
    })
  })
})
