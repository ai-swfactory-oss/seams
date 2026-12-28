export interface HostFacts {
  readonly os: string
  readonly arch: string
  readonly libc: 'glibc' | 'musl'
}

export type CaptureMode = 'in-place' | 'overlay'

export const captureFor = (facts: HostFacts): CaptureMode => (facts.os === 'linux' ? 'overlay' : 'in-place')
