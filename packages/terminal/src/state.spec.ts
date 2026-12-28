import { expect, it } from 'vitest'

import { parseTerminalState } from './state'

it('a terminal state with held writes but no pending list parses to the whole terminal state refusal', () => {
  expect(parseTerminalState({ input: '', output: [], closed: [], writes: { kind: 'held' } })).toEqual({
    ok: false,
    error: { kind: 'invalid-terminal-state', field: 'writes' },
  })
})

it.each([
  { given: 'null', value: null, field: 'state' },
  { given: 'no closed list', value: { input: '', output: [] }, field: 'closed' },
  { given: 'output to stdin', value: { input: '', output: [{ stream: 'stdin', text: 'x' }], closed: [] }, field: 'output' },
  { given: 'an unknown closed stream', value: { input: '', output: [], closed: ['tty'] }, field: 'closed' },
  { given: 'no writes', value: { input: '', output: [], closed: [], holdWrites: true }, field: 'writes' },
])('parseTerminalState refuses a value that holds no terminal state, naming the first field it cannot read: $given', ({ value, field }) => {
  expect(parseTerminalState(value)).toEqual({ ok: false, error: { kind: 'invalid-terminal-state', field } })
})
