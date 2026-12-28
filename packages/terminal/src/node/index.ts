import process from 'node:process'
import type { Readable, Writable } from 'node:stream'

import { takeLine } from '../domain/lines'
import type { Result } from '../domain/result'
import { err, fromThrowing, ok } from '../domain/result'
import type { Terminal, TerminalStream, WriteOutcome } from '../index'

type WriteFailed = Extract<WriteOutcome, { readonly kind: 'failed' }>

type ReaderGoneCode = 'EPIPE' | 'ERR_STREAM_DESTROYED'

interface NoText {
  readonly kind: 'no-text'
}

const WRITTEN: WriteOutcome = { kind: 'written' }
const CLOSED: WriteOutcome = { kind: 'closed' }
const NOT_AN_ERROR: WriteFailed = { kind: 'failed', reason: 'the host write failed with a value that is not an Error' }
const NO_TEXT: NoText = { kind: 'no-text' }

const parseReaderGone = (error: unknown): Result<ReaderGoneCode, WriteFailed> => {
  if (!(error instanceof Error)) return err(NOT_AN_ERROR)
  const failed: WriteFailed = { kind: 'failed', reason: error.message }
  if (!('code' in error)) return err(failed)
  const { code } = error
  return code === 'EPIPE' || code === 'ERR_STREAM_DESTROYED' ? ok(code) : err(failed)
}

const parseChunk = (chunk: unknown): Result<string, NoText> => (typeof chunk === 'string' ? ok(chunk) : err(NO_TEXT))

const ignoreError = (): void => undefined

interface StreamFailure {
  readonly kind: 'stream-failed'
  readonly message: string
}

type Prepared = Result<void, StreamFailure>

const streamFailureOf = (caught: unknown): StreamFailure => {
  if (caught instanceof Error) return { kind: 'stream-failed', message: caught.message }
  return { kind: 'stream-failed', message: 'the host stream failed with a value that is not an Error' }
}

const errorOf = (failure: StreamFailure): Error => new Error(failure.message)

const writeTo = async (target: Writable, text: string, prepared: Prepared): Promise<WriteOutcome> => {
  if (!prepared.ok) return { kind: 'failed', reason: prepared.error.message }
  if (!target.writable) return CLOSED
  try {
    await new Promise<void>((resolve, reject) => {
      target.write(text, error => {
        if (error == null) resolve()
        else reject(error)
      })
    })
    return WRITTEN
  } catch (error) {
    const gone = parseReaderGone(error)
    return gone.ok ? CLOSED : gone.error
  }
}

const nextChunk = (source: Readable, prepared: Prepared): Promise<string | undefined> =>
  new Promise((resolve, reject) => {
    if (!prepared.ok) {
      reject(errorOf(prepared.error))
      return
    }
    if (source.errored !== null) {
      reject(source.errored)
      return
    }
    const attempt = (): void => {
      const read = fromThrowing((): Result<string, NoText> => parseChunk(source.read()), streamFailureOf)
      if (!read.ok) {
        onError(errorOf(read.error))
        return
      }
      const chunk = read.value
      if (chunk.ok) {
        settle(chunk.value)
      } else if (source.readableEnded) {
        settle(undefined)
      }
    }
    const onError = (error: Error): void => {
      detach()
      reject(error)
    }
    const onEnd = (): void => {
      settle(undefined)
    }
    const detach = (): void => {
      const detached = fromThrowing((): void => {
        source.off('readable', attempt)
        source.off('end', onEnd)
        source.off('error', onError)
      }, streamFailureOf)
      if (!detached.ok) reject(errorOf(detached.error))
    }
    const settle = (value: string | undefined): void => {
      detach()
      resolve(value)
    }
    const attached = fromThrowing((): void => {
      source.on('readable', attempt)
      source.once('end', onEnd)
      source.once('error', onError)
    }, streamFailureOf)
    if (!attached.ok) {
      reject(errorOf(attached.error))
      return
    }
    attempt()
  })

const readerOf = (source: Readable, prepared: Prepared): Pick<Terminal, 'readLine' | 'readAll'> => {
  let buffered = ''
  return {
    readLine: async () => {
      while (!buffered.includes('\n')) {
        const chunk = await nextChunk(source, prepared)
        if (chunk === undefined) break
        buffered += chunk
      }
      const { line, rest } = takeLine(buffered)
      buffered = rest
      return line
    },
    readAll: async () => {
      for (let chunk = await nextChunk(source, prepared); chunk !== undefined; chunk = await nextChunk(source, prepared)) {
        buffered += chunk
      }
      const all = buffered
      buffered = ''
      return all
    },
  }
}

export interface NodeTerminalStreams {
  readonly stdin: Readable
  readonly stdout: Writable
  readonly stderr: Writable
}

export const createTerminalOverStreams = (streams: NodeTerminalStreams): Terminal => {
  const targets: Readonly<Record<TerminalStream, Writable>> = { stdout: streams.stdout, stderr: streams.stderr }
  const prepared = fromThrowing((): void => {
    streams.stdin.setEncoding('utf8')
    targets.stdout.on('error', ignoreError)
    targets.stderr.on('error', ignoreError)
  }, streamFailureOf)
  return {
    write: (stream, text) => writeTo(targets[stream], text, prepared),
    ...readerOf(streams.stdin, prepared),
  }
}

export const createNodeTerminal = (): Terminal =>
  createTerminalOverStreams({ stdin: process.stdin, stdout: process.stdout, stderr: process.stderr })
