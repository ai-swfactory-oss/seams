import { err, ok } from '../domain/result'
import { streamBytes } from '../domain/stream'
import type { Random, RandomState, RandomUnavailable, SeededRandomState, UnavailableRandomState } from '../index'

export interface MemoryRandom extends Random {
  readonly state: () => RandomState
}

const UNAVAILABLE: RandomUnavailable = { kind: 'random-unavailable' }

const createSeededRandom = (initial: SeededRandomState): MemoryRandom => {
  const { seed } = initial
  let drawn = initial.drawn
  return {
    bytes: count => {
      const out = streamBytes(seed, drawn, count)
      drawn += count
      return ok(out)
    },
    state: () => ({ kind: 'seeded', seed, drawn }),
  }
}

const createUnavailableRandom = (initial: UnavailableRandomState): MemoryRandom => ({
  bytes: () => err(UNAVAILABLE),
  state: () => initial,
})

export const createMemoryRandom = (initial: RandomState): MemoryRandom => {
  switch (initial.kind) {
    case 'seeded':
      return createSeededRandom(initial)
    case 'unavailable':
      return createUnavailableRandom(initial)
  }
}
