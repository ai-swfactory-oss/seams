import { createMemoryRandom, type MemoryRandom } from '@ai-swfactory-oss/random/memory'
import { beforeEach, describe, expect, it } from 'vitest'

import { createIdsSdk } from './ids'
import type { Ids } from './types'

describe('a random port after one v4 UUID', () => {
  let random: MemoryRandom
  let ids: Ids

  beforeEach(() => {
    random = createMemoryRandom({ kind: 'seeded', seed: 7, drawn: 0 })
    ids = createIdsSdk({}, { random })
    ids.uuid()
  })

  describe('after a second v4 UUID', () => {
    beforeEach(() => {
      ids.uuid()
    })

    it('a v4 UUID draws sixteen bytes from the random port for each UUID', () => {
      expect(random.state()).toEqual({ kind: 'seeded', seed: 7, drawn: 32 })
    })
  })
})
