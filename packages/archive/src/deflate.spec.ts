import { beforeAll, describe, expect, it } from 'vitest'

import { inflateRaw } from './deflate'

describe('inflateRaw on a reserved block type', () => {
  let reservedBlockType: Uint8Array

  beforeAll(() => {
    reservedBlockType = Uint8Array.of(0xff)
  })

  it('inflating bytes that are not raw deflate returns the whole malformed bad-deflate value', async () => {
    expect(await inflateRaw(reservedBlockType, 1024)).toEqual({ kind: 'malformed', reason: 'bad-deflate' })
  })
})
