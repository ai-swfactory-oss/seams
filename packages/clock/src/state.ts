import type { Result } from '@ai-swfactory-oss/fp'
import { err, ok } from '@ai-swfactory-oss/fp'

import type { ClockState, ClockStateRefusal } from './types'

export const parseClockState = (value: unknown): Result<ClockState, ClockStateRefusal> => {
  if (typeof value !== 'object' || value === null) return err({ kind: 'invalid-clock-state', field: 'state' })
  if (!('now' in value)) return err({ kind: 'invalid-clock-state', field: 'now' })
  if (!('monotonic' in value)) return err({ kind: 'invalid-clock-state', field: 'monotonic' })
  const { now, monotonic } = value
  if (typeof now !== 'number' || !Number.isFinite(now)) return err({ kind: 'invalid-clock-state', field: 'now' })
  if (typeof monotonic !== 'number' || !Number.isFinite(monotonic)) return err({ kind: 'invalid-clock-state', field: 'monotonic' })
  return ok({ now, monotonic })
}
