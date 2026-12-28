import { normalisePath } from '../paths'
import { err, type Result } from '../result'
import type { InvalidPath } from '../types'

export const changedPath = (path: string): Result<string, InvalidPath> => {
  const normalised = normalisePath(path)
  return normalised.ok && normalised.value === '' ? err({ kind: 'invalid-path', path }) : normalised
}

export const isWithin = (path: string, directory: string): boolean =>
  directory === '' || path === directory || path.startsWith(`${directory}/`)

export const relativeTo = (path: string, directory: string): string => (directory === '' ? path : path.slice(directory.length + 1))
