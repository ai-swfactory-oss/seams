import { beforeAll, describe, expect, it } from 'vitest'

import { createMemoryClock } from '../memory/index'
import { type ClockPorts, generateClockState } from './index'

const START = 1_767_225_600_000

describe('generateClockState', () => {
  let ports: ClockPorts

  beforeAll(() => {
    ports = { clock: createMemoryClock({ now: START, monotonic: 1_000, pending: [] }) }
  })

  it('a generated clock state records the whole now and monotonic time of the clock', () => {
    expect(generateClockState({ ports })).toEqual({ now: START, monotonic: 1_000 })
  })
})
