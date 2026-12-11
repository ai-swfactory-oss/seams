import { describe, expect, it } from 'vitest'

import { createMemoryClock } from '../src/memory/index'

const start = 1_767_225_600_000

describe('a memory clock moves its monotonic time only on waits', () => {
  it('monotonic() starts at the given value and moves by exactly d on wait(d), and state() reports it beside now', async () => {
    const clock = createMemoryClock({ now: start, monotonic: 1_000 })
    const seen = [clock.monotonic(), clock.monotonic(), clock.now()]

    await clock.wait(250)
    seen.push(clock.monotonic(), clock.now())
    await clock.wait(0)
    seen.push(clock.monotonic(), clock.now())
    const refused = await clock.wait(-1).then(
      () => 'resolved',
      () => 'refused',
    )
    seen.push(clock.monotonic(), clock.now())

    expect([seen, refused, clock.state()]).toStrictEqual([
      [1_000, 1_000, start, 1_250, start + 250, 1_250, start + 250, 1_250, start + 250],
      'refused',
      { now: start + 250, monotonic: 1_250 },
    ])
  })
})
