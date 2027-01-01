import type { Result } from '@ai-swfactory-oss/fp'
import { err, ok } from '@ai-swfactory-oss/fp'

export type Instant = number

declare const DURATION: unique symbol

export type Duration = number & { readonly [DURATION]: true }

export type MonotonicTime = number

export interface InvalidDuration {
  readonly kind: 'invalid-duration'
  readonly duration: number
}

const isDuration = (duration: number): duration is Duration => Number.isFinite(duration) && duration >= 0

export const parseDuration = (duration: number): Result<Duration, InvalidDuration> =>
  isDuration(duration) ? ok(duration) : err({ kind: 'invalid-duration', duration })

export type WaitOutcome = { readonly kind: 'elapsed' } | { readonly kind: 'aborted' }

export interface Clock {
  readonly now: () => Instant
  readonly monotonic: () => MonotonicTime
  readonly wait: (duration: Duration) => Promise<void>
  readonly abortableWait: (duration: Duration, options: { readonly signal: AbortSignal }) => Promise<WaitOutcome>
}

export interface ClockState {
  readonly now: Instant
  readonly monotonic: MonotonicTime
}

export interface ClockStateRefusal {
  readonly kind: 'invalid-clock-state'
  readonly field: 'state' | 'now' | 'monotonic'
}
