import { comparePaths } from '../paths'
import { err, ok, type Result } from '../result'
import type { DuplicatePath } from '../types'

interface Listed {
  readonly path: string
}

export const withoutDuplicatePath = <T extends Listed>(entries: readonly T[]): Result<readonly T[], DuplicatePath> => {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { path } of entries) {
    if (seen.has(path)) duplicates.add(path)
    seen.add(path)
  }
  const [path] = [...duplicates].sort(comparePaths)
  return path === undefined ? ok(entries) : err({ kind: 'duplicate-path', path })
}
