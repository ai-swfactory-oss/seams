import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import type { FailedChange } from '@ai-swfactory-oss/files'

import { childPathOf, type StatEntry } from '../domain/in-place'
import { err, ok, type Result } from '../domain/result'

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

export interface NotAnErrno {
  readonly kind: 'not-an-errno'
}

const NOT_AN_ERRNO: NotAnErrno = { kind: 'not-an-errno' }

export const codeOf = (caught: unknown): Result<string, NotAnErrno> => {
  if (typeof caught !== 'object') return err(NOT_AN_ERRNO)
  if (caught === null) return err(NOT_AN_ERRNO)
  if ('code' in caught) {
    const { code } = caught
    if (typeof code === 'string') return ok(code)
  }
  return err(NOT_AN_ERRNO)
}

export const codeTextOf = (code: Result<string, NotAnErrno>): string => {
  if (code.ok) return code.value
  return 'unknown'
}

const failureOf = (code: Result<string, NotAnErrno>): FailedChange => ({
  kind: 'failed',
  reason: 'unrecognised',
  code: codeTextOf(code),
})

const failedBy = (caught: unknown): FailedChange => failureOf(codeOf(caught))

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

const listedOf = (root: string, directory: string): Promise<Listed> =>
  Promise.resolve(directory)
    .then(path => readdir(join(root, path)))
    .then((names): Listed => ({ kind: 'listed', names }), failedBy)

const statedOf = (root: string, entry: string): Promise<Stated> =>
  Promise.resolve(entry)
    .then(path => lstat(join(root, path)))
    .then((stats): Stated => ({ kind: 'stated', stats }), failedBy)

const walkDirectory = async (root: string, directory: string): Promise<WalkResult> => {
  const listed = await listedOf(root, directory)
  if (listed.kind === 'failed') return listed
  const entries: StatEntry[] = []
  for (const name of listed.names) {
    const path = childPathOf(directory, name)
    const stated = await statedOf(root, path)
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
