import { describe, expect, it } from 'vitest'

import { parseTerminalState } from './state'

it('a terminal state with held writes but no pending list parses to the whole terminal state refusal', () => {
  expect(parseTerminalState({ input: '', output: [], closed: [], writes: { kind: 'held' } })).toEqual({
    ok: false,
    error: { kind: 'invalid-terminal-state', field: 'writes' },
  })
})

describe('parseTerminalState refuses a value that holds no terminal state, naming the first field it cannot read', () => {
  it('names the state for null', () => {
    expect(parseTerminalState(null)).toStrictEqual({ ok: false, error: { kind: 'invalid-terminal-state', field: 'state' } })
  })

  it('names closed when there is no closed list', () => {
    expect(parseTerminalState({ input: '', output: [] })).toStrictEqual({
      ok: false,
      error: { kind: 'invalid-terminal-state', field: 'closed' },
    })
  })

  it('names output when a write in it goes to stdin', () => {
    expect(parseTerminalState({ input: '', output: [{ stream: 'stdin', text: 'x' }], closed: [] })).toStrictEqual({
      ok: false,
      error: { kind: 'invalid-terminal-state', field: 'output' },
    })
  })

  it('names closed when it lists an unknown stream', () => {
    expect(parseTerminalState({ input: '', output: [], closed: ['tty'] })).toStrictEqual({
      ok: false,
      error: { kind: 'invalid-terminal-state', field: 'closed' },
    })
  })

  it('names writes when there are none', () => {
    expect(parseTerminalState({ input: '', output: [], closed: [], holdWrites: true })).toStrictEqual({
      ok: false,
      error: { kind: 'invalid-terminal-state', field: 'writes' },
    })
  })
})
