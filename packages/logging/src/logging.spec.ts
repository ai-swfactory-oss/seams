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

describe('the terminal after log calls', () => {
  let oneRecord: MemoryTerminal
  let eachLevel: MemoryTerminal
  let coloured: MemoryTerminal
  let closed: MemoryTerminal

  beforeAll(async () => {
    oneRecord = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    await createLoggingSdk({ facts: PLAIN }, { terminal: oneRecord }).log({
      level: 'info',
      message: 'listening',
      fields: { port: 8080, host: 'localhost', ready: true, user: null },
    })
    eachLevel = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    const logging = createLoggingSdk({ facts: PLAIN }, { terminal: eachLevel })
    await logging.log({ level: 'debug', message: 'a', fields: {} })
    await logging.log({ level: 'info', message: 'b', fields: {} })
    await logging.log({ level: 'warn', message: 'c', fields: {} })
    await logging.log({ level: 'error', message: 'd', fields: {} })
    coloured = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    await createLoggingSdk(
      { facts: { env: {}, tty: { stdin: true, stdout: true, stderr: true, columns: 80 } } },
      { terminal: coloured },
    ).log({ level: 'error', message: 'failed', fields: { code: 2 } })
    closed = createMemoryTerminal({ input: '', output: [], closed: ['stderr'], writes: { kind: 'immediate' } })
    await createLoggingSdk({ facts: PLAIN }, { terminal: closed }).log({ level: 'info', message: 'lost', fields: {} })
  })

  it('a record is written as one stderr line: the level label, the message, then key=value fields in order', () => {
    expect(oneRecord.state()).toEqual({
      input: '',
      output: [{ stream: 'stderr', text: 'INFO listening port=8080 host=localhost ready=true user=null\n' }],
      closed: [],
      writes: { kind: 'immediate' },
    })
  })

  it('logging labels each level, and writes nothing to stdout', () => {
    expect(eachLevel.state()).toEqual({
      input: '',
      output: [
        { stream: 'stderr', text: 'DEBUG a\n' },
        { stream: 'stderr', text: 'INFO b\n' },
        { stream: 'stderr', text: 'WARN c\n' },
        { stream: 'stderr', text: 'ERROR d\n' },
      ],
      closed: [],
      writes: { kind: 'immediate' },
    })
  })

  it('logging on a TTY stderr colours the level label', () => {
    expect(coloured.state()).toEqual({
      input: '',
      output: [{ stream: 'stderr', text: '\u001b[31mERROR\u001b[39m failed code=2\n' }],
      closed: [],
      writes: { kind: 'immediate' },
    })
  })

  it('a record written after stderr has closed is not collected', () => {
    expect(closed.state()).toEqual({ input: '', output: [], closed: ['stderr'], writes: { kind: 'immediate' } })
  })
})
