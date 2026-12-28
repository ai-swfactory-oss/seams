import { err, ok, type Result } from '@ai-swfactory-oss/fp'

import type { CheckedTree, InvalidPath, NonEmptyDirectory, Tree, TreeEntry } from './types'

export const normalisePath = (path: string): Result<string, InvalidPath> => {
  const invalid = err<InvalidPath>({ kind: 'invalid-path', path })
  if (path.startsWith('/') || path.includes('\0')) return invalid
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (segment === '..') return invalid
    if (segment !== '' && segment !== '.') segments.push(segment)
  }
  return ok(segments.join('/'))
}

export const joinPath = (directory: string, name: string): string => (directory === '' ? name : `${directory}/${name}`)

export const parentsOf = (path: string): string[] => {
  const segments = path.split('/')
  return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join('/'))
}

export const comparePaths = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export const escapeGlob = (path: string): string => path.replace(/[\\*?{}[\],]/gu, '\\$&')

interface Listed {
  readonly path: string
  readonly kind: string
}

export const withoutNonEmptyDirectory = <T extends Listed>(entries: readonly T[]): Result<readonly T[], NonEmptyDirectory> => {
  const holders = new Set(entries.flatMap(entry => parentsOf(entry.path)))
  const [path] = entries
    .filter(entry => entry.kind === 'directory' && holders.has(entry.path))
    .map(entry => entry.path)
    .sort(comparePaths)
  return path === undefined ? ok(entries) : err({ kind: 'non-empty-directory', path })
}

export const listedTree = (entries: Iterable<TreeEntry>, keep: (path: string) => boolean): Tree => {
  const all = [...entries]
  const nonEmpty = new Set(all.flatMap(entry => parentsOf(entry.path)))
  return {
    entries: all
      .filter(entry => keep(entry.path) && (entry.kind !== 'directory' || !nonEmpty.has(entry.path)))
      .sort((a, b) => comparePaths(a.path, b.path)),
  }
}

export type TreeOfEntries = CheckedTree | { readonly kind: 'not-a-directory'; readonly path: string }

export const treeOfEntries = (entries: Iterable<TreeEntry>): TreeOfEntries => {
  const byPath = new Map<string, TreeEntry>()
  for (const entry of entries) byPath.set(entry.path, entry)
  for (const path of Array.from(byPath.keys()).sort(comparePaths)) {
    const blocked = parentsOf(path).find(parent => {
      const holder = byPath.get(parent)
      return holder !== undefined && holder.kind !== 'directory'
    })
    if (blocked !== undefined) return { kind: 'not-a-directory', path: blocked }
  }
  const checked = withoutNonEmptyDirectory([...byPath.values()])
  return checked.ok ? { kind: 'tree', tree: listedTree(checked.value, () => true) } : checked.error
}
