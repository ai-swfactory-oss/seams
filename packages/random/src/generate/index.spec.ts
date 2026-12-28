import { beforeAll, describe, expect, it } from 'vitest'

import { createMemoryRandom, type MemoryRandom } from '../memory/index'
import { generateRandomState } from './index'

describe('a random port after one generated state', () => {
  let random: MemoryRandom

  beforeAll(() => {
    random = createMemoryRandom({ kind: 'seeded', seed: 7, drawn: 0 })
    generateRandomState({ drawn: 3 }, { random })
  })

  it('the random generator draws the four seed bytes from the port', () => {
    expect(random.state()).toEqual({ kind: 'seeded', seed: 7, drawn: 4 })
  })
})
