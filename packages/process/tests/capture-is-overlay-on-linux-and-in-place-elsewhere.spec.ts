import { describe, expect, it } from 'vitest'

import { captureFor } from '../src/index'

describe('captureFor', () => {
  it('captures through an overlay on Linux', () => {
    expect([captureFor({ os: 'linux', arch: 'x64', libc: 'glibc' }), captureFor({ os: 'linux', arch: 'arm64', libc: 'musl' })]).toEqual([
      'overlay',
      'overlay',
    ])
  })

  it('runs in place on macOS', () => {
    expect([captureFor({ os: 'darwin', arch: 'arm64', libc: 'musl' }), captureFor({ os: 'darwin', arch: 'x64', libc: 'musl' })]).toEqual([
      'in-place',
      'in-place',
    ])
  })
})
