import { err, ok, type Result } from '@ai-swfactory-oss/fp'

import type { ExitCode, InvalidExitCode } from './types'

const HIGHEST = 255

const isExitCode = (value: number): value is ExitCode => Number.isInteger(value) && value >= 0 && value <= HIGHEST

export const exitCodeOf = (value: number): Result<ExitCode, InvalidExitCode> =>
  isExitCode(value) ? ok(value) : err({ kind: 'invalid-exit-code', value })

const known = (value: 0 | 1): ExitCode => (isExitCode(value) ? value : known(0))

export const EXIT_SUCCESS: ExitCode = known(0)

export const EXIT_FAILURE: ExitCode = known(1)
