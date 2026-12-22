import type { Ending } from '../types'

export type ObservedState = { readonly kind: 'exited'; readonly exitCode: number } | { readonly kind: 'running' }

export const endingAfterLimit = (started: Ending, observed: ObservedState): Ending =>
  started.kind === 'timed-out' && observed.kind === 'exited' ? { kind: 'exited', exitCode: observed.exitCode } : started
