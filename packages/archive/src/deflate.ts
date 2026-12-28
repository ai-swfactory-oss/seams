import { concatBytes } from '@ai-swfactory-oss/bytes'
import { err, fromPromise, ok, type Result } from '@ai-swfactory-oss/fp'

import type { DeflateFailed, Inflated, TooLarge } from './types'

interface StreamFailed {
  readonly kind: 'failed'
}

type Streamed = { readonly kind: 'bytes'; readonly bytes: Uint8Array } | StreamFailed | TooLarge

const STREAM_FAILED: StreamFailed = { kind: 'failed' }

const streamFailed = (): StreamFailed => STREAM_FAILED

const chunkOf = (chunk: unknown): Result<Uint8Array, StreamFailed> => {
  if (chunk instanceof Uint8Array) return ok(chunk)
  return err(STREAM_FAILED)
}

const collected = async (stream: CompressionStream | DecompressionStream, limit: number): Promise<Streamed> => {
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const read = await fromPromise(reader.read(), streamFailed)
    if (!read.ok) return read.error
    if (read.value.done) return { kind: 'bytes', bytes: concatBytes(chunks) }
    const chunk = chunkOf(read.value.value)
    if (!chunk.ok) return chunk.error
    total += chunk.value.byteLength
    if (total > limit) {
      const cancelled = await fromPromise(reader.cancel(), streamFailed)
      if (!cancelled.ok) return cancelled.error
      return { kind: 'too-large', limit }
    }
    chunks.push(chunk.value)
  }
}

const streamed = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Streamed> => {
  const writer = stream.writable.getWriter()
  const written = writer
    .write(new Uint8Array(bytes))
    .then(() => writer.close())
    .then(
      () => undefined,
      () => undefined,
    )
  const result = await collected(stream, limit)
  await written
  return result
}

export const deflateRaw = async (bytes: Uint8Array): Promise<Result<Uint8Array, DeflateFailed>> => {
  const result = await streamed(bytes, new CompressionStream('deflate-raw'), Number.POSITIVE_INFINITY)
  if (result.kind !== 'bytes') return err({ kind: 'deflate-failed' })
  return ok(result.bytes)
}

export const inflateRaw = async (bytes: Uint8Array, limit: number): Promise<Inflated> => {
  const result = await streamed(bytes, new DecompressionStream('deflate-raw'), limit)
  return result.kind === 'failed' ? { kind: 'malformed', reason: 'bad-deflate' } : result
}
