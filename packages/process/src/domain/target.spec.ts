import { describe, expect, it } from 'vitest'

import { selectTarget } from './target'

describe('the target selected for a host', () => {
  it('given linux x64 musl and a table holding linux-x64 and linux-x64-glibc, selection returns the linux-x64 entry', () => {
    expect(
      selectTarget({ os: 'linux', arch: 'x64', libc: 'musl' }, { 'linux-x64': 'any/bin/tool', 'linux-x64-glibc': 'glibc/bin/tool' }),
    ).toStrictEqual({ ok: true, value: { target: 'linux-x64', specifier: 'any/bin/tool' } })
  })

  it('given linux x64 glibc and a table holding only linux-x64-musl, selection returns no entry', () => {
    expect(selectTarget({ os: 'linux', arch: 'x64', libc: 'glibc' }, { 'linux-x64-musl': 'tool-musl/bin/tool' })).toStrictEqual({
      ok: false,
      error: { kind: 'no-entry', target: 'linux-x64-glibc' },
    })
  })
})
