import { beforeAll, describe, expect, it } from 'vitest'

import { concatBytes } from './concat'

describe('concatBytes', () => {
  let parts: readonly Uint8Array[]

  beforeAll(() => {
    parts = [Uint8Array.of(1, 2), new Uint8Array(), Uint8Array.of(3), Uint8Array.of(4, 5, 6)]
  })

  it('puts every part one after another, empty parts included', () => {
    expect(concatBytes(parts)).toStrictEqual(new Uint8Array([1, 2, 3, 4, 5, 6]))
  })
})
