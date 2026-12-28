import { describe, expect, it } from 'vitest'

import { captureFor } from './capture'

describe('captureFor', () => {
  it('captures through an overlay on Linux', () => {
    expect(captureFor({ os: 'linux', arch: 'x64', libc: 'glibc' })).toBe('overlay')
  })

  it('captures through an overlay on arm64 Linux with musl', () => {
    expect(captureFor({ os: 'linux', arch: 'arm64', libc: 'musl' })).toBe('overlay')
  })

  it('runs in place on macOS', () => {
    expect(captureFor({ os: 'darwin', arch: 'arm64', libc: 'musl' })).toBe('in-place')
  })

  it('runs in place on x64 macOS', () => {
    expect(captureFor({ os: 'darwin', arch: 'x64', libc: 'musl' })).toBe('in-place')
  })
})
