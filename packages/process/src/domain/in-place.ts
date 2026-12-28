import { comparePaths, escapeGlob, joinPath, normalisePath, type Tree, type TreeEntry } from '@ai-swfactory-oss/files'

import type { OverlayChange } from '../overlay'

export interface StatEntry {
  readonly path: string
  readonly kind: 'file' | 'directory' | 'symlink' | 'pipe'
  readonly size: number
  readonly mtimeMs: number
  readonly executable: boolean
}

interface WalkDiff {
  readonly changes: readonly OverlayChange[]
  readonly contentPaths: readonly string[]
}

type Detected = { readonly kind: 'change'; readonly change: OverlayChange } | { readonly kind: 'content'; readonly path: string }

const depthOf = (path: string): number => path.split('/').length

const deepestFirst = (a: string, b: string): number => {
  const deeper = depthOf(b) - depthOf(a)
  return deeper === 0 ? comparePaths(a, b) : deeper
}

const isGone = (entry: StatEntry, now: StatEntry | undefined): boolean => {
  if (now === undefined) return true
  return now.kind !== entry.kind
}

const contentDiffers = (was: StatEntry, now: StatEntry): boolean => {
  if (was.size !== now.size) return true
  return was.mtimeMs !== now.mtimeMs
}

const contentAt = (path: string): Detected => ({ kind: 'content', path })

const added = (entry: StatEntry): Detected[] => {
  switch (entry.kind) {
    case 'directory':
      return [{ kind: 'change', change: { kind: 'mkdir', path: entry.path } }]
    case 'pipe':
      return [{ kind: 'change', change: { kind: 'pipe', path: entry.path } }]
    case 'file':
    case 'symlink':
      return [contentAt(entry.path)]
  }
}

const kept = (was: StatEntry, now: StatEntry): Detected[] => {
  switch (now.kind) {
    case 'directory':
    case 'pipe':
      return []
    case 'symlink':
      return contentDiffers(was, now) ? [contentAt(now.path)] : []
    case 'file':
      if (contentDiffers(was, now)) return [contentAt(now.path)]

      return was.executable === now.executable
        ? []
        : [{ kind: 'change', change: { kind: 'stat', path: now.path, executable: now.executable } }]
  }
}

const detected = (now: StatEntry, was: StatEntry | undefined): Detected[] => {
  if (was === undefined) return added(now)
  return was.kind === now.kind ? kept(was, now) : added(now)
}

export const diffWalks = (before: readonly StatEntry[], after: readonly StatEntry[]): WalkDiff => {
  const beforeAt = new Map(before.map(entry => [entry.path, entry]))
  const afterAt = new Map(after.map(entry => [entry.path, entry]))
  const deletes = before
    .filter(entry => isGone(entry, afterAt.get(entry.path)))
    .map(entry => entry.path)
    .sort(deepestFirst)
    .map((path): OverlayChange => ({ kind: 'delete', path }))
  const found = [...after].sort((a, b) => comparePaths(a.path, b.path)).flatMap(entry => detected(entry, beforeAt.get(entry.path)))
  return {
    changes: [...deletes, ...found.flatMap(item => (item.kind === 'change' ? [item.change] : []))],
    contentPaths: found.flatMap(item => (item.kind === 'content' ? [item.path] : [])),
  }
}

const changeAt = (path: string, entry: TreeEntry | undefined): OverlayChange => {
  if (entry === undefined) return { kind: 'delete', path }
  switch (entry.kind) {
    case 'file':
      return { kind: 'write', path, content: entry.content, executable: entry.executable }
    case 'symlink':
      return { kind: 'symlink', path, target: entry.target }
    case 'directory':
      return { kind: 'mkdir', path }
    case 'pipe':
      return { kind: 'pipe', path }
  }
}

export const contentChanges = (contentPaths: readonly string[], tree: Tree): OverlayChange[] => {
  const entries = new Map(tree.entries.map(entry => [entry.path, entry]))
  return contentPaths.map(path => changeAt(path, entries.get(path)))
}

type InsidePaths =
  | { readonly kind: 'inside'; readonly inside: string; readonly cwd: string }
  | { readonly kind: 'refused'; readonly message: string }

export const insidePathsOf = (relativeLocation: string, location: string, cwd: string, root: string): InsidePaths => {
  const inside = normalisePath(relativeLocation)
  if (!inside.ok) return { kind: 'refused', message: `the location ${location} is outside the root ${root}` }
  if (inside.value === '') return { kind: 'refused', message: `the location ${location} is the root itself, not a path inside it` }
  const insideCwd = normalisePath(cwd)
  if (!insideCwd.ok) return { kind: 'refused', message: `the working directory ${cwd} is not inside the root ${root}` }
  return { kind: 'inside', inside: inside.value, cwd: insideCwd.value }
}

export const snapshotIncludeOf = (contentPaths: readonly string[]): string[] => contentPaths.map(escapeGlob)

export const childPathOf = (directory: string, name: string): string => joinPath(directory, name)
