import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import type { FailedChange } from '@ai-swfactory-oss/files'

import { childPathOf, type StatEntry } from '../domain/in-place'

type WalkResult = { readonly kind: 'walked'; readonly entries: readonly StatEntry[] } | FailedChange

interface StatFacts {
  readonly isDirectory: () => boolean
  readonly isSymbolicLink: () => boolean
  readonly isFile: () => boolean
  readonly isFIFO: () => boolean
  readonly mode: number
  readonly size: number
  readonly mtimeMs: number
}

export const codeOf = (caught: unknown): string => {
  if (typeof caught !== 'object') return 'unknown'
  if (caught === null) return 'unknown'
  if ('code' in caught) {
    const { code } = caught
    return typeof code === 'string' ? code : 'unknown'
  }
  return 'unknown'
}

const failureOf = (caught: unknown): FailedChange => ({ kind: 'failed', reason: 'unrecognised', code: codeOf(caught) })

const entriesOf = (path: string, stats: StatFacts): StatEntry[] => {
  const facts = { path, size: stats.size, mtimeMs: stats.mtimeMs, executable: (stats.mode & 0o100) !== 0 }
  if (stats.isDirectory()) return [{ ...facts, kind: 'directory' }]
  if (stats.isSymbolicLink()) return [{ ...facts, kind: 'symlink' }]
  if (stats.isFile()) return [{ ...facts, kind: 'file' }]
  if (stats.isFIFO()) return [{ ...facts, kind: 'pipe' }]
  return []
}

type Listed = { readonly kind: 'listed'; readonly names: readonly string[] } | FailedChange
type Stated = { readonly kind: 'stated'; readonly stats: StatFacts } | FailedChange

const walkDirectory = async (root: string, directory: string): Promise<WalkResult> => {
  const listed = await readdir(join(root, directory)).then((names): Listed => ({ kind: 'listed', names }), failureOf)
  if (listed.kind === 'failed') return listed
  const entries: StatEntry[] = []
  for (const name of listed.names) {
    const path = childPathOf(directory, name)
    const stated = await lstat(join(root, path)).then((stats): Stated => ({ kind: 'stated', stats }), failureOf)
    if (stated.kind === 'failed') return stated
    entries.push(...entriesOf(path, stated.stats))
    if (stated.stats.isDirectory()) {
      const inner = await walkDirectory(root, path)
      if (inner.kind === 'failed') return inner
      entries.push(...inner.entries)
    }
  }
  return { kind: 'walked', entries }
}

export const walkRoot = (root: string): Promise<WalkResult> => walkDirectory(root, '')
