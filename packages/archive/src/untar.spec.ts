import { beforeAll, describe, expect, it } from 'vitest'

import { readTar } from './untar'

describe('a tar whose entries cannot all be read', () => {
  let twoFiles: Uint8Array
  let withBadSecondHeader: Uint8Array

  beforeAll(() => {
    const encoder = new TextEncoder()
    const end = '\0'.repeat(1024)
    const fields = '0000644\0' + '0000000\0' + '0000000\0' + '00000000000\0' + '00000000000\0'
    const first = `${'a.txt'.padEnd(100, '\0')}${fields}006714\0 0`.padEnd(257, '\0').concat('ustar\0', '00').padEnd(512, '\0')
    const second = `${'b.txt'.padEnd(100, '\0')}${fields}006715\0 0`.padEnd(257, '\0').concat('ustar\0', '00').padEnd(512, '\0')
    twoFiles = encoder.encode(first + second + end)
    withBadSecondHeader = encoder.encode(first + second.replace('b.txt', 'q.txt') + end)
  })

  it('reading a tar over the entry-count limit fails instead of returning a partial list', () => {
    expect(readTar(twoFiles, 1)).toStrictEqual({ kind: 'too-many-entries', limit: 1 })
  })

  it('reading a tar fails at the first malformed header and reports no partial list as complete', () => {
    expect(readTar(withBadSecondHeader, 100)).toStrictEqual({ kind: 'malformed', reason: 'bad-checksum', offset: 512 })
  })
})
