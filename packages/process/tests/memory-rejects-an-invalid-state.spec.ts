import { err, ok } from '@ai-swfactory-oss/fp'
import { describe, expect, it } from 'vitest'

import { parseProcessState } from '../src/index'
import { createMemoryProcess } from '../src/memory/index'
import { LINT, LINT_ENTRY } from './fixtures'

const INVALID = [
  ['an execution whose stdout is a number', { entries: [{ ...LINT_ENTRY, execution: { ...LINT_ENTRY.execution, stdout: 42 } }] }],
  ['no entries', {}],
  ['entries that are not a list', { entries: 'none' }],
  ['an entry with no invocation', { entries: [{ execution: LINT_ENTRY.execution }] }],
  ['an invocation with no program', { entries: [{ ...LINT_ENTRY, invocation: { ...LINT_ENTRY.invocation, program: null } }] }],
  ['an execution of an unknown kind', { entries: [{ ...LINT_ENTRY, execution: { ...LINT_ENTRY.execution, kind: 'vanished' } }] }],
] as const

describe('parsing a state that is not a process state', () => {
  it.each(INVALID)('refuses as malformed a state that holds %s', (_, state) => {
    expect(parseProcessState(state)).toStrictEqual(err({ kind: 'malformed' }))
  })
})

describe('a valid state read from JSON', () => {
  it('parses the JSON text to the state', () => {
    expect(parseProcessState(JSON.parse(JSON.stringify({ entries: [LINT_ENTRY] })))).toStrictEqual(ok({ entries: [LINT_ENTRY] }))
  })

  it('builds a memory process over the typed state that answers its invocation', async () => {
    expect(await createMemoryProcess({ entries: [LINT_ENTRY] }).execute(LINT)).toStrictEqual({
      kind: 'exited',
      exitCode: 0,
      stdout: new Uint8Array(),
      stderr: new Uint8Array(),
      changes: [],
    })
  })
})
