import {
  type Change,
  comparePaths,
  escapeGlob,
  type Files,
  joinPath,
  normalisePath,
  type Snapshot,
  type Tree,
  type TreeEntry,
  treeOfEntries,
} from '@ai-swfactory-oss/files'
import { treeDigest } from '@ai-swfactory-oss/files/generate'

import type { ContentStore, ContentStoreData, ContentStorePorts, Got, Refused, RootRefused } from './types'

const MISSING: Got = { kind: 'missing' }

const changeOf = (at: string, entry: TreeEntry): Change => {
  const path = joinPath(at, entry.path)
  if (entry.kind === 'file') return { kind: 'write', path, content: entry.content, executable: entry.executable }
  if (entry.kind === 'symlink') return { kind: 'symlink', path, target: entry.target }
  if (entry.kind === 'pipe') return { kind: 'pipe', path }
  return { kind: 'mkdir', path }
}

const refusalOf = (tree: Tree): Refused | undefined => {
  let previous: string | undefined
  for (const { path } of tree.entries) {
    const normalised = normalisePath(path)
    if (path === '' || !normalised.ok || normalised.value !== path) return { kind: 'refused', reason: 'path-not-normal', path }
    const order = previous === undefined ? -1 : comparePaths(previous, path)
    if (order === 0) return { kind: 'refused', reason: 'duplicate-path', path }
    if (order > 0) return { kind: 'refused', reason: 'out-of-order', path }
    previous = path
  }
  const checked = treeOfEntries(tree.entries)
  return checked.kind === 'tree' ? undefined : { kind: 'refused', reason: checked.kind, path: checked.path }
}

const held = (files: Files, root: string, digest: string): Promise<Snapshot> =>
  files.snapshot({ root, include: [`${escapeGlob(digest)}/**`], exclude: [] })

const storedEntryOf = (path: string, entry: TreeEntry): TreeEntry =>
  entry.kind === 'file'
    ? { path, kind: 'file', content: entry.content, executable: entry.executable, links: entry.links }
    : { ...entry, path }

const treeAt = async (at: string, digest: string, entries: readonly TreeEntry[]): Promise<Got> => {
  if (entries.length === 0 || entries.some(entry => entry.path === at && entry.kind !== 'directory')) return MISSING
  const tree = {
    entries: entries.flatMap(entry => (entry.path === at ? [] : [storedEntryOf(entry.path.slice(at.length + 1), entry)])),
  }
  return (await treeDigest(tree)) === digest ? { kind: 'tree', tree } : MISSING
}

export const createContentStoreSdk = (data: ContentStoreData, { files }: ContentStorePorts): ContentStore | RootRefused => {
  const normalisedRoot = normalisePath(data.root)
  if (!normalisedRoot.ok) return { kind: 'refused', reason: 'invalid-root', root: data.root }
  const root = normalisedRoot.value
  return {
    put: async tree => {
      const refused = refusalOf(tree)
      if (refused !== undefined) return refused
      const digest = await treeDigest(tree)
      const at = joinPath(root, digest)
      const snapshot = await held(files, root, digest)
      if (snapshot.kind === 'failed') return snapshot
      const existing = snapshot.tree.entries
      if ((await treeAt(at, digest, existing)).kind === 'tree') return { kind: 'stored', digest }
      const cleared: readonly Change[] = existing.length === 0 ? [] : [{ kind: 'delete', path: at }]
      const outcomes = await files.apply([...cleared, { kind: 'mkdir', path: at }, ...tree.entries.map(entry => changeOf(at, entry))])
      const [failure] = outcomes.flatMap(outcome => (outcome.kind === 'failed' ? [outcome] : []))
      return failure ?? { kind: 'stored', digest }
    },
    get: async digest => {
      const snapshot = await held(files, root, digest)
      return snapshot.kind === 'failed' ? snapshot : treeAt(joinPath(root, digest), digest, snapshot.tree.entries)
    },
  }
}
