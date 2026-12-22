import { describe, expect, it } from 'vitest'

import { parseClockState } from '../src/index'

const start = 1_767_225_600_000

describe('a clock state carries its monotonic time', () => {
  it('parseClockState keeps a finite monotonic beside now', () => {
    const kept = [
      { now: start, monotonic: 1_500.25 },
      JSON.parse(JSON.stringify({ now: start, monotonic: 0 })),
      { now: start, monotonic: -42, extra: 'dropped' },
    ].map(value => parseClockState(value))

    expect(kept).toStrictEqual([
      { now: start, monotonic: 1_500.25 },
      { now: start, monotonic: 0 },
      { now: start, monotonic: -42 },
    ])
  })

  it('parseClockState refuses a state whose monotonic is missing or not a finite number', () => {
    const refused = [
      { now: start },
      { now: start, monotonic: '1000' },
      { now: start, monotonic: null },
      { now: start, monotonic: Number.NaN },
      { now: start, monotonic: Number.POSITIVE_INFINITY },
      { now: start, monotonic: Number.NEGATIVE_INFINITY },
      { monotonic: 1_000 },
    ].map(value => parseClockState(value))

    expect(refused).toStrictEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined])
  })
})
