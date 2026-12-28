import { beforeAll, describe, expect, it } from 'vitest'

import { listTgz } from './listing'

describe('the limits of a tgz listing', () => {
  let tgz: Uint8Array
  let inflatesPastTheLimit: Uint8Array

  beforeAll(() => {
    tgz = Buffer.from(
      'H4sIAAAAAAAC/+3UMQ6AIAyF4c6ewhMoCHqf0hgHF6KYeHwb42B0Fgfet5R0YfobWWaexpabtCf6hlGD9+dUz6m621v31jhrqTaUwbYmXvR7KhNXBAWLV//h1/7du3+H/nMIAQcA/Y+t/Nq/f/ffo/8cRAQHAACgQAdoO4XOABAAAA==',
      'base64',
    )
    inflatesPastTheLimit = Buffer.from(
      'H4sIAAAAAAAC/+3NsQmAMBQE0D+KI4QQdB4La8Fo4/QGsckA2vhec8c1dy7bWuNdqRlLubPpM3fb06eUcwwpPnDUfd7aZQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/1wy+Qy3AAYBAA==',
      'base64',
    )
  })

  it('listing a tgz over the size limit fails instead of returning a list', async () => {
    expect(await listTgz(tgz, { maxBytes: 32, maxEntries: 100 })).toStrictEqual({ kind: 'too-large', limit: 32 })
  })

  it('listing a small tgz that inflates past the size limit fails instead of returning a list', async () => {
    expect(await listTgz(inflatesPastTheLimit, { maxBytes: 4096, maxEntries: 100 })).toStrictEqual({ kind: 'too-large', limit: 4096 })
  })

  it('listing a tgz at the entry-count limit returns every entry', async () => {
    expect(await listTgz(tgz, { maxBytes: 1048576, maxEntries: 3 })).toStrictEqual({
      kind: 'entries',
      entries: [
        { path: 'package/a.txt', kind: 'file', size: 2 },
        { path: 'package/b.txt', kind: 'file', size: 3 },
        { path: 'package/c.txt', kind: 'file', size: 4 },
      ],
    })
  })
})
