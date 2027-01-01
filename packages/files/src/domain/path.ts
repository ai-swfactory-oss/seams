import { normalisePath } from '../paths'
import { err, type Result } from '../result'
import type { InvalidPath } from '../types'

export const changedPath = (path: string): Result<string, InvalidPath> => {
  const normalised = normalisePath(path)
  return normalised.ok && normalised.value === '' ? err({ kind: 'invalid-path', path }) : normalised
}
