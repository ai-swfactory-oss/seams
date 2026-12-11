export type Instant = number

export type Duration = number

export type MonotonicTime = number

export interface Clock {
  readonly now: () => Instant
  readonly monotonic: () => MonotonicTime
  readonly wait: (duration: Duration) => Promise<void>
}

export interface ClockState {
  readonly now: Instant
  readonly monotonic: MonotonicTime
}
