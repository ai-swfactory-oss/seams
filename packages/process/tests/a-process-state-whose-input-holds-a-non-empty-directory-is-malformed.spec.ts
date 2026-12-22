import { err } from '@ai-swfactory-oss/fp'
import { describe, expect, it } from 'vitest'

import { parseProcessState, type ProcessEntryJson, type ProcessState } from '../src/index'
import { LINT_ENTRY } from './fixtures'

const ENTRY_WITH_A_NON_EMPTY_DIRECTORY: ProcessEntryJson = {
  ...LINT_ENTRY,
  invocation: {
    ...LINT_ENTRY.invocation,
    input: {
      entries: [
        { path: 'config', kind: 'directory' },
        { path: 'config/a.yaml', kind: 'file', content: 'YTogMQo=', executable: false },
      ],
    },
  },
}

const STATE: ProcessState = { entries: [ENTRY_WITH_A_NON_EMPTY_DIRECTORY] }

describe('a process state whose input holds a non-empty directory', () => {
  it('is malformed: parseProcessState returns the malformed refusal', () => {
    expect(parseProcessState(STATE)).toStrictEqual(err({ kind: 'malformed' }))
  })

  it('is refused as data when read from JSON text, never reaching a memory process', () => {
    expect(parseProcessState(JSON.parse(JSON.stringify(STATE)))).toStrictEqual(err({ kind: 'malformed' }))
  })
})
