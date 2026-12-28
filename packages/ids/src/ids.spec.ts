import { createMemoryRandom, type MemoryRandom } from '@ai-swfactory-oss/random/memory'
import { beforeAll, describe, expect, it } from 'vitest'

import { createIdsSdk } from './ids'

describe('a random port after two v4 UUIDs', () => {
  let random: MemoryRandom

  beforeAll(() => {
    random = createMemoryRandom({ kind: 'seeded', seed: 7, drawn: 0 })
    const ids = createIdsSdk({}, { random })
    ids.uuid()
    ids.uuid()
  })

  it('a v4 UUID draws sixteen bytes from the random port for each UUID', () => {
    expect(random.state()).toEqual({ kind: 'seeded', seed: 7, drawn: 32 })
  })
})
