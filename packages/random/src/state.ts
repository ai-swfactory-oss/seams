import type { Result } from '@ai-swfactory-oss/fp'
import { err, ok } from '@ai-swfactory-oss/fp'

import type { RandomState, RandomStateRefusal, UnavailableRandomState } from './types'

const UNAVAILABLE_STATE: UnavailableRandomState = { kind: 'unavailable' }

export const parseRandomState = (value: unknown): Result<RandomState, RandomStateRefusal> => {
  if (typeof value !== 'object' || value === null) return err({ kind: 'invalid-random-state', field: 'state' })
  if (!('kind' in value)) return err({ kind: 'invalid-random-state', field: 'state' })
  if (value.kind === 'unavailable') return ok(UNAVAILABLE_STATE)
  if (value.kind !== 'seeded') return err({ kind: 'invalid-random-state', field: 'state' })
  if (!('seed' in value)) return err({ kind: 'invalid-random-state', field: 'seed' })
  if (!('drawn' in value)) return err({ kind: 'invalid-random-state', field: 'drawn' })
  const { seed, drawn } = value
  if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff)
    return err({ kind: 'invalid-random-state', field: 'seed' })
  if (typeof drawn !== 'number' || !Number.isInteger(drawn) || drawn < 0) return err({ kind: 'invalid-random-state', field: 'drawn' })
  return ok({ kind: 'seeded', seed, drawn })
}
