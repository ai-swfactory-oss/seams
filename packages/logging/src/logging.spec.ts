import { createMemoryTerminal, type MemoryTerminal } from '@ai-swfactory-oss/terminal/memory'
import { beforeAll, describe, expect, it } from 'vitest'

import { createLoggingSdk } from './logging'
import type { Logging, LoggingData } from './types'

const PLAIN: LoggingData['facts'] = { env: {}, tty: { stdin: false, stdout: false, stderr: false, columns: undefined } }

describe('the answer of a log call', () => {
  let open: Logging
  let closed: Logging

  beforeAll(() => {
    open = createLoggingSdk(
      { facts: PLAIN },
      { terminal: createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } }) },
    )
    closed = createLoggingSdk(
      { facts: PLAIN },
      { terminal: createMemoryTerminal({ input: '', output: [], closed: ['stderr'], writes: { kind: 'immediate' } }) },
    )
  })

  it('a record written to the memory terminal resolves as written', async () => {
    expect(
      await open.log({ level: 'info', message: 'listening', fields: { port: 8080, host: 'localhost', ready: true, user: null } }),
    ).toEqual({ kind: 'written' })
  })

  it('a record written after stderr has closed resolves as closed', async () => {
    expect(await closed.log({ level: 'info', message: 'lost', fields: {} })).toEqual({ kind: 'closed' })
  })
})

describe('the terminal after a log call', () => {
  describe('with one record that has fields', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: PLAIN }, { terminal }).log({
        level: 'info',
        message: 'listening',
        fields: { port: 8080, host: 'localhost', ready: true, user: null },
      })
    })

    it('a record is written as one stderr line: the level label, the message, then key=value fields in order', () => {
      expect(terminal.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: 'INFO listening port=8080 host=localhost ready=true user=null\n' }],
        closed: [],
        writes: { kind: 'immediate' },
      })
    })
  })

  describe('at the debug level', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: PLAIN }, { terminal }).log({ level: 'debug', message: 'a', fields: {} })
    })

    it('logging labels a debug record DEBUG, and writes nothing to stdout', () => {
      expect(terminal.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: 'DEBUG a\n' }],
        closed: [],
        writes: { kind: 'immediate' },
      })
    })
  })

  describe('at the warn level', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: PLAIN }, { terminal }).log({ level: 'warn', message: 'c', fields: {} })
    })

    it('logging labels a warn record WARN', () => {
      expect(terminal.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: 'WARN c\n' }],
        closed: [],
        writes: { kind: 'immediate' },
      })
    })
  })

  describe('at the error level', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: PLAIN }, { terminal }).log({ level: 'error', message: 'd', fields: {} })
    })

    it('logging labels an error record ERROR', () => {
      expect(terminal.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: 'ERROR d\n' }],
        closed: [],
        writes: { kind: 'immediate' },
      })
    })
  })

  describe('on a TTY', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: { env: {}, tty: { stdin: true, stdout: true, stderr: true, columns: 80 } } }, { terminal }).log({
        level: 'error',
        message: 'failed',
        fields: { code: 2 },
      })
    })

    it('logging on a TTY stderr colours the level label', () => {
      expect(terminal.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: '\u001b[31mERROR\u001b[39m failed code=2\n' }],
        closed: [],
        writes: { kind: 'immediate' },
      })
    })
  })

  describe('with stderr closed', () => {
    let terminal: MemoryTerminal

    beforeAll(async () => {
      terminal = createMemoryTerminal({ input: '', output: [], closed: ['stderr'], writes: { kind: 'immediate' } })
      await createLoggingSdk({ facts: PLAIN }, { terminal }).log({ level: 'info', message: 'lost', fields: {} })
    })

    it('a record written after stderr has closed is not collected', () => {
      expect(terminal.state()).toStrictEqual({ input: '', output: [], closed: ['stderr'], writes: { kind: 'immediate' } })
    })
  })
})
