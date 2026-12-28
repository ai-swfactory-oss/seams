import type { Result } from '@ai-swfactory-oss/fp'
import { flatMap, pipe } from '@ai-swfactory-oss/fp'

import { parseRandomState } from '../state'
import type { ByteCount, ByteCountRefusal, Random, RandomState, RandomStateRefusal, RandomUnavailable } from '../types'
import { parseByteCount } from '../types'

export interface RandomGeneration {
  readonly drawn: number
}

export interface RandomPorts {
  readonly random: Random
}

const SEED_BYTES = 4

const seedOf = (bytes: Uint8Array): number => bytes.reduce((seed, byte) => seed * 256 + byte, 0)

export const generateRandomState = (
  call: RandomGeneration,
  ports: RandomPorts,
): Result<RandomState, ByteCountRefusal | RandomUnavailable | RandomStateRefusal> =>
  pipe(
    parseByteCount(SEED_BYTES),
    flatMap((count: ByteCount) => ports.random.bytes(count)),
    flatMap((bytes: Uint8Array) => parseRandomState({ kind: 'seeded', seed: seedOf(bytes), drawn: call.drawn })),
  )
