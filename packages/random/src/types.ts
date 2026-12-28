import type { Result } from '@ai-swfactory-oss/fp'
import { err, ok } from '@ai-swfactory-oss/fp'

const MAX_BYTE_COUNT = 65_536

declare const BYTE_COUNT: unique symbol

export type ByteCount = number & { readonly [BYTE_COUNT]: true }

export interface ByteCountRefusal {
  readonly kind: 'invalid-byte-count'
  readonly count: number
}

const isByteCount = (count: number): count is ByteCount => Number.isInteger(count) && count >= 0 && count <= MAX_BYTE_COUNT

export const parseByteCount = (count: number): Result<ByteCount, ByteCountRefusal> => {
  if (isByteCount(count)) return ok(count)
  return err({ kind: 'invalid-byte-count', count })
}

const NO_BYTES = 0

const byteCountOrNone = (count: number): ByteCount => {
  if (isByteCount(count)) return count
  return byteCountOrNone(NO_BYTES)
}

const UUID_BYTES = 16

export const UUID_BYTE_COUNT: ByteCount = byteCountOrNone(UUID_BYTES)

export interface RandomUnavailable {
  readonly kind: 'random-unavailable'
}

export interface Random {
  readonly bytes: (count: ByteCount) => Result<Uint8Array, RandomUnavailable>
}

export interface SeededRandomState {
  readonly kind: 'seeded'
  readonly seed: number
  readonly drawn: number
}

export interface UnavailableRandomState {
  readonly kind: 'unavailable'
}

export type RandomState = SeededRandomState | UnavailableRandomState

export interface RandomStateRefusal {
  readonly kind: 'invalid-random-state'
  readonly field: 'state' | 'seed' | 'drawn'
}
