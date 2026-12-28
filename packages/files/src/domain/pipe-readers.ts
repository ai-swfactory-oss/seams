import type { PipeLine } from '../types'

interface PipeReader {
  readonly deliver: (line: string) => void
}

type FirstReader = { readonly kind: 'reader'; readonly reader: PipeReader } | { readonly kind: 'none' }

export interface PipeReaders {
  readonly open: (path: string, signal: AbortSignal) => AsyncIterable<PipeLine>
  readonly first: (path: string) => FirstReader
}

interface HeldReader extends PipeReader {
  readonly next: () => Promise<IteratorResult<PipeLine>>
  readonly close: () => void
}

type Waiting = { readonly kind: 'waiting'; readonly resolve: (result: IteratorResult<PipeLine>) => void } | { readonly kind: 'idle' }

const IDLE: Waiting = { kind: 'idle' }

const NONE: FirstReader = { kind: 'none' }

const ENDED: IteratorResult<PipeLine> = { done: true, value: undefined }

const lineOf = (text: string): IteratorResult<PipeLine> => ({ done: false, value: { kind: 'line', text } })

const heldReader = (signal: AbortSignal, release: () => void): HeldReader => {
  const queued: string[] = []
  let waiting: Waiting = IDLE
  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    release()
    if (waiting.kind === 'waiting') waiting.resolve(ENDED)
    waiting = IDLE
  }
  signal.addEventListener('abort', close, { once: true })
  return {
    deliver: line => {
      if (waiting.kind === 'idle') {
        queued.push(line)
        return
      }
      waiting.resolve(lineOf(line))
      waiting = IDLE
    },
    next: () => {
      const [line] = queued
      if (line !== undefined) {
        queued.shift()
        return Promise.resolve(lineOf(line))
      }
      if (closed) return Promise.resolve(ENDED)
      return new Promise(resolve => {
        waiting = { kind: 'waiting', resolve }
      })
    },
    close,
  }
}

export const NO_LINES: AsyncIterable<PipeLine> = {
  [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve(ENDED) }),
}

export const pipeReaders = (): PipeReaders => {
  const held = new Map<string, readonly HeldReader[]>()
  const readersAt = (path: string): readonly HeldReader[] => [...held].flatMap(([key, readers]) => (key === path ? readers : []))
  const release = (path: string, reader: HeldReader): void => {
    const remaining = readersAt(path).filter(other => other !== reader)
    if (remaining.length === 0) held.delete(path)
    else held.set(path, remaining)
  }
  return {
    open: (path, signal) => {
      if (signal.aborted) return NO_LINES
      const reader: HeldReader = heldReader(signal, () => {
        release(path, reader)
      })
      held.set(path, [...readersAt(path), reader])
      return {
        [Symbol.asyncIterator]: () => ({
          next: reader.next,
          return: () => {
            reader.close()
            return Promise.resolve(ENDED)
          },
        }),
      }
    },
    first: path =>
      readersAt(path).reduce<FirstReader>((found, reader) => (found.kind === 'reader' ? found : { kind: 'reader', reader }), NONE),
  }
}
