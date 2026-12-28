import type { ByteCount } from '../types'

const GOLDEN_GAMMA = 0x9e3779b9

const wordAt = (seed: number, index: number): number => {
  let z = (seed + Math.imul(index + 1, GOLDEN_GAMMA)) >>> 0
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad)
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
  return (z ^ (z >>> 15)) >>> 0
}

export const streamBytes = (seed: number, from: number, count: ByteCount): Uint8Array => {
  const word = seed >>> 0
  return Uint8Array.from({ length: count }, (_, offset) => {
    const position = from + offset
    return (wordAt(word, Math.floor(position / 4)) >>> ((position % 4) * 8)) & 0xff
  })
}
