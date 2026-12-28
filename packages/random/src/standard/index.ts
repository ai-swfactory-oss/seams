import { err, ok } from '../domain/result'
import type { Random, RandomUnavailable } from '../index'

const UNAVAILABLE: RandomUnavailable = { kind: 'random-unavailable' }

export const createStandardRandom = (): Random => ({
  bytes: count => {
    try {
      return ok(crypto.getRandomValues(new Uint8Array(count)))
    } catch {
      return err(UNAVAILABLE)
    }
  },
})
