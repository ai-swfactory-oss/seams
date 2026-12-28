import { beforeAll, describe, expect, it } from 'vitest'

import { formatUuidV4 } from './uuid'

describe('a v4 UUID from sixteen bytes', () => {
  let bytes: Uint8Array

  beforeAll(() => {
    bytes = Uint8Array.of(0xf0, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe, 0xff)
  })

  it('is a version 4, variant 1 UUID in its canonical form', () => {
    expect(formatUuidV4(bytes)).toBe('f0f1f2f3-f4f5-46f7-b8f9-fafbfcfdfeff')
  })
})
