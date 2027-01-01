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

describe('the memory terminal reads all input not read yet', () => {
  let started: MemoryTerminal

  beforeAll(async () => {
    started = createMemoryTerminal({ input: 'head\nbody\nmore\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await started.readLine()
  })

  it('reads the rest after one line', async () => {
    expect(await started.readAll()).toBe('body\nmore\n')
  })
})

describe('the memory terminal reads nothing after all its input, when one line is read', () => {
  let emptied: MemoryTerminal

  beforeEach(async () => {
    emptied = createMemoryTerminal({ input: 'head\nbody\nmore\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await emptied.readLine()
  })

  describe('and then the rest', () => {
    beforeEach(async () => {
      await emptied.readAll()
    })

    it('reads an empty text after the rest', async () => {
      expect(await emptied.readAll()).toBe('')
    })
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

describe('the state of the memory terminal after a write to stdout', () => {
  let open: MemoryTerminal

  beforeEach(async () => {
    open = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'immediate' } })
    await open.write('stdout', 'a')
  })

  describe('then one to stderr', () => {
    beforeEach(async () => {
      await open.write('stderr', 'b')
    })

    describe('then one to stdout again', () => {
      beforeEach(async () => {
        await open.write('stdout', 'c')
      })

      it('the memory terminal collects every write in order, with its stream', () => {
        expect(open.state()).toStrictEqual({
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
    })
  })
})

describe('the state of the memory terminal after a write to a closed stdout', () => {
  let stdoutClosed: MemoryTerminal

  beforeEach(async () => {
    stdoutClosed = createMemoryTerminal({ input: '', output: [], closed: ['stdout'], writes: { kind: 'immediate' } })
    await stdoutClosed.write('stdout', 'lost')
  })

  describe('then one to stderr', () => {
    beforeEach(async () => {
      await stdoutClosed.write('stderr', 'kept')
    })

    it('the memory terminal collects nothing for a write to a stream whose reader is gone', () => {
      expect(stdoutClosed.state()).toStrictEqual({
        input: '',
        output: [{ stream: 'stderr', text: 'kept' }],
        closed: ['stdout'],
        writes: { kind: 'immediate' },
      })
    })
  })
})

describe('a memory terminal that has read one line', () => {
  let terminal: MemoryTerminal

  beforeEach(async () => {
    terminal = createMemoryTerminal({ input: 'x\ny\n', output: [], closed: [], writes: { kind: 'immediate' } })
    await terminal.readLine()
  })

  describe('and another one made from its state', () => {
    let continued: MemoryTerminal

    beforeEach(() => {
      continued = createMemoryTerminal(terminal.state())
    })

    it('the memory terminal continues from a reported state', async () => {
      expect(await continued.readLine()).toBe('y')
    })
  })
})

describe('held writes before release', () => {
  let holding: MemoryTerminal

  beforeAll(async () => {
    holding = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'held', pending: [] } })
    await Promise.race([holding.write('stdout', 'a'), Promise.resolve()])
  })

  it('a held write is listed as pending and not in output', () => {
    expect(holding.state()).toStrictEqual({
      input: '',
      output: [],
      closed: [],
      writes: { kind: 'held', pending: [{ stream: 'stdout', text: 'a' }] },
    })
  })
})

describe('a held write to an open stdout', () => {
  let open: MemoryTerminal
  let first: Promise<WriteOutcome>

  beforeEach(() => {
    open = createMemoryTerminal({ input: '', output: [], closed: [], writes: { kind: 'held', pending: [] } })
    first = open.write('stdout', 'a')
  })

  describe('then one to stderr', () => {
    let second: Promise<WriteOutcome>

    beforeEach(() => {
      second = open.write('stderr', 'b')
    })

    describe('after release', () => {
      beforeEach(async () => {
        open.release()
        await first
        await second
      })

      it('the memory terminal holds its writes until released and then writes the whole output in order', () => {
        expect(open.state()).toStrictEqual({
          input: '',
          output: [
            { stream: 'stdout', text: 'a' },
            { stream: 'stderr', text: 'b' },
          ],
          closed: [],
          writes: { kind: 'held', pending: [] },
        })
      })
    })
  })
})

describe('a held write to a closed stdout', () => {
  let stdoutClosed: MemoryTerminal
  let answer: Promise<WriteOutcome>

  beforeEach(() => {
    stdoutClosed = createMemoryTerminal({ input: '', output: [], closed: ['stdout'], writes: { kind: 'held', pending: [] } })
    answer = stdoutClosed.write('stdout', 'a')
  })

  describe('after release', () => {
    beforeEach(async () => {
      stdoutClosed.release()
      await answer
    })

    it('a held write to a closed stream records nothing on release', () => {
      expect(stdoutClosed.state()).toStrictEqual({
        input: '',
        output: [],
        closed: ['stdout'],
        writes: { kind: 'held', pending: [] },
      })
    })
  })
})
