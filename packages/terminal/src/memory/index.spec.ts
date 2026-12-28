import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { TerminalWrite, WriteOutcome } from '../index'
import { createMemoryTerminal, type MemoryTerminal } from './index'

describe('the memory terminal replays scripted input line by line, then reports its end', () => {
  let terminal: MemoryTerminal

  beforeEach(() => {
    terminal = createMemoryTerminal({ input: 'one\r\ntwo\nthree', output: [], closed: [], writes: { kind: 'immediate' } })
  })

  it('reads the first line without its line ending', async () => {
    expect(await terminal.readLine()).toEqual('one')
  })

  describe('after one line', () => {
    beforeEach(async () => {
      await terminal.readLine()
    })

    it('reads the second line', async () => {
      expect(await terminal.readLine()).toEqual('two')
    })

    describe('after two lines', () => {
      beforeEach(async () => {
        await terminal.readLine()
      })

      it('reads the last line, which has no line ending', async () => {
        expect(await terminal.readLine()).toEqual('three')
      })

      describe('after three lines', () => {
        beforeEach(async () => {
          await terminal.readLine()
        })

        it('reports the end of the input', async () => {
          expect(await terminal.readLine()).toEqual(undefined)
        })
      })
    })
  })
})

describe('the memory terminal reads all input not read yet, and nothing after that', () => {
  let started: MemoryTerminal
  let emptied: MemoryTerminal

  beforeAll(async () => {
    started = createMemoryTerminal({ input: 'head\nbody\nmore\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await started.readLine()
    emptied = createMemoryTerminal({ input: 'head\nbody\nmore\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await emptied.readLine()
    await emptied.readAll()
  })

  it('reads the rest after one line', async () => {
    expect(await started.readAll()).toEqual('body\nmore\n')
  })

  it('reads an empty text after the rest', async () => {
    expect(await emptied.readAll()).toEqual('')
  })
})

describe('a write to the memory terminal', () => {
  let open: MemoryTerminal
  let stdoutClosed: MemoryTerminal

  beforeAll(() => {
    open = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    stdoutClosed = createMemoryTerminal({ input: '', output: [], closed: ['stdout'], writes: { kind: 'immediate' } })
  })

  it.each<TerminalWrite>([
    { stream: 'stdout', text: 'a' },
    { stream: 'stderr', text: 'b' },
  ])('the memory terminal resolves every write to an open stream as written: $stream', async ({ stream, text }) => {
    expect(await open.write(stream, text)).toEqual({ kind: 'written' })
  })

  it('the memory terminal answers a write to a stream whose reader is gone as closed', async () => {
    expect(await stdoutClosed.write('stdout', 'lost')).toEqual({ kind: 'closed' })
  })

  it('a write to the other stream is still written when the reader of one is gone', async () => {
    expect(await stdoutClosed.write('stderr', 'kept')).toEqual({ kind: 'written' })
  })
})

describe('the state of the memory terminal after writes', () => {
  let open: MemoryTerminal
  let stdoutClosed: MemoryTerminal

  beforeAll(async () => {
    open = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    await open.write('stdout', 'a')
    await open.write('stderr', 'b')
    await open.write('stdout', 'c')
    stdoutClosed = createMemoryTerminal({ input: '', output: [], closed: ['stdout'], writes: { kind: 'immediate' } })
    await stdoutClosed.write('stdout', 'lost')
    await stdoutClosed.write('stderr', 'kept')
  })

  it('the memory terminal collects every write in order, with its stream', () => {
    expect(open.state()).toEqual({
      input: '',
      output: [
        { stream: 'stdout', text: 'a' },
        { stream: 'stderr', text: 'b' },
        { stream: 'stdout', text: 'c' },
      ],
      closed: [],
      writes: { kind: 'immediate' },
    })
  })

  it('the memory terminal collects nothing for a write to a stream whose reader is gone', () => {
    expect(stdoutClosed.state()).toEqual({
      input: '',
      output: [{ stream: 'stderr', text: 'kept' }],
      closed: ['stdout'],
      writes: { kind: 'immediate' },
    })
  })
})

describe('a memory terminal made from the state of another one', () => {
  let continued: MemoryTerminal

  beforeAll(async () => {
    const terminal = createMemoryTerminal({ input: 'x\ny\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await terminal.readLine()
    continued = createMemoryTerminal(terminal.state())
  })

  it('the memory terminal continues from a reported state', async () => {
    expect(await continued.readLine()).toEqual('y')
  })
})

describe('held writes before release', () => {
  let answers: readonly Promise<WriteOutcome | string>[]
  let holding: MemoryTerminal

  beforeAll(async () => {
    const untouched = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'held', pending: [] } })
    answers = [untouched.write('stdout', 'a'), Promise.resolve('pending')]
    holding = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'held', pending: [] } })
    await Promise.race([holding.write('stdout', 'a'), Promise.resolve()])
  })

  it('a held write is still pending before release', async () => {
    expect(await Promise.race(answers)).toEqual('pending')
  })

  it('a held write is listed as pending and not in output', () => {
    expect(holding.state()).toEqual({
      input: '',
      output: [],
      closed: [],
      writes: { kind: 'held', pending: [{ stream: 'stdout', text: 'a' }] },
    })
  })
})

describe('held writes after release', () => {
  let open: MemoryTerminal
  let stdoutClosed: MemoryTerminal
  let toOpen: readonly Promise<WriteOutcome>[]
  let toClosed: readonly Promise<WriteOutcome>[]

  beforeAll(async () => {
    open = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'held', pending: [] } })
    toOpen = [open.write('stdout', 'a'), open.write('stderr', 'b')]
    open.release()
    await Promise.all(toOpen)
    stdoutClosed = createMemoryTerminal({ input: '', output: [], closed: ['stdout'], writes: { kind: 'held', pending: [] } })
    toClosed = [stdoutClosed.write('stdout', 'a')]
    stdoutClosed.release()
    await Promise.all(toClosed)
  })

  it('release resolves the held writes as written', async () => {
    expect(await Promise.all(toOpen)).toEqual([{ kind: 'written' }, { kind: 'written' }])
  })

  it('the memory terminal holds its writes until released and then writes the whole output in order', () => {
    expect(open.state()).toEqual({
      input: '',
      output: [
        { stream: 'stdout', text: 'a' },
        { stream: 'stderr', text: 'b' },
      ],
      closed: [],
      writes: { kind: 'held', pending: [] },
    })
  })

  it('a held write to a closed stream resolves as closed on release', async () => {
    expect(await Promise.all(toClosed)).toEqual([{ kind: 'closed' }])
  })

  it('a held write to a closed stream records nothing on release', () => {
    expect(stdoutClosed.state()).toEqual({ input: '', output: [], closed: ['stdout'], writes: { kind: 'held', pending: [] } })
  })
})
