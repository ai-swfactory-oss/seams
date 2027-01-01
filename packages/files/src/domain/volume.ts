import { listedTree, parentsOf } from '../paths'
import type { Change, FileEntry, KnownChangeFailure, Selection, Snapshot, Tree, TreeEntry } from '../types'
import { changedPath } from './path'
import { selectionMatcher } from './selection'
import { isWithin } from './within'

interface StoredFile {
  readonly path: string
  readonly kind: 'file'
  readonly content: Uint8Array
  readonly executable: boolean
  readonly node: symbol
}

type Stored = Exclude<TreeEntry, FileEntry> | StoredFile

export type Volume = ReadonlyMap<string, Stored>

const storedFile = (path: string, content: Uint8Array, executable: boolean): StoredFile => ({
  path,
  kind: 'file',
  content,
  executable,
  node: Symbol(path),
})

const storedOf = (entry: TreeEntry): Stored => (entry.kind === 'file' ? storedFile(entry.path, entry.content, entry.executable) : entry)

const withParents = (volume: Map<string, Stored>, path: string): void => {
  for (const parent of parentsOf(path)) {
    if (!volume.has(parent)) volume.set(parent, { path: parent, kind: 'directory' })
  }
}

export const volumeOf = (tree: Tree): Volume => {
  const volume = new Map<string, Stored>()
  for (const entry of tree.entries) {
    withParents(volume, entry.path)
    volume.set(entry.path, storedOf(entry))
  }
  return volume
}

const countedEntriesOf = (volume: Volume): TreeEntry[] => {
  const stored = [...volume.values()]
  const nodes = stored.flatMap(entry => (entry.kind === 'file' ? [entry.node] : []))
  return stored.map(entry =>
    entry.kind === 'file'
      ? {
          path: entry.path,
          kind: 'file',
          content: entry.content,
          executable: entry.executable,
          links: nodes.filter(node => node === entry.node).length,
        }
      : entry,
  )
}

export const treeOfVolume = (volume: Volume): Tree => listedTree(countedEntriesOf(volume), () => true)

export const snapshotOf = (volume: Volume, selection: Selection): Snapshot => {
  const selected = selectionMatcher(selection)
  return selected.ok
    ? { kind: 'snapshot', tree: listedTree(countedEntriesOf(volume), selected.value.selects) }
    : { kind: 'failed', reason: 'invalid-path' }
}

type Step = { readonly kind: 'placed'; readonly volume: Volume } | { readonly kind: 'failed'; readonly failure: KnownChangeFailure }

const placed = (volume: Volume): Step => ({ kind: 'placed', volume })

const failed = (failure: KnownChangeFailure): Step => ({ kind: 'failed', failure })

const parentBlocks = (volume: Volume, path: string): boolean =>
  parentsOf(path).some(parent => {
    const entry = volume.get(parent)
    return entry !== undefined && entry.kind !== 'directory'
  })

const place = (volume: Volume, entry: Stored): Step => {
  if (parentBlocks(volume, entry.path)) return failed('not-a-directory')
  const next = new Map(volume)
  withParents(next, entry.path)
  next.set(entry.path, entry)
  return placed(next)
}

const without = (volume: Volume, path: string): Map<string, Stored> => new Map([...volume].filter(([key]) => !isWithin(key, path)))

const moved = (volume: Volume, from: string, to: string): Step => {
  if (!volume.has(from)) return failed('not-found')
  if (volume.has(to)) return failed('exists')
  if (parentBlocks(volume, to)) return failed('not-a-directory')
  const next = without(volume, from)
  withParents(next, to)
  for (const [path, entry] of volume) {
    if (isWithin(path, from)) {
      const at = `${to}${path.slice(from.length)}`
      next.set(at, { ...entry, path: at })
    }
  }
  return placed(next)
}

const linked = (volume: Volume, from: string, to: string): Step => {
  const source = volume.get(from)
  if (source === undefined) return failed('not-found')
  if (source.kind === 'directory') return failed('is-a-directory')
  if (volume.has(to)) return failed('exists')
  return place(volume, { ...source, path: to })
}

export const stepOf = (volume: Volume, change: Change): Step => {
  if (change.kind === 'move' || change.kind === 'link') {
    const from = changedPath(change.from)
    const to = changedPath(change.to)
    if (!from.ok || !to.ok) return failed('invalid-path')
    if (change.kind === 'link') return linked(volume, from.value, to.value)
    return isWithin(to.value, from.value) ? failed('invalid-path') : moved(volume, from.value, to.value)
  }
  const normalised = changedPath(change.path)
  if (!normalised.ok) return failed('invalid-path')
  const path = normalised.value
  const existing = volume.get(path)
  switch (change.kind) {
    case 'write':
      if (existing?.kind === 'directory') return failed('is-a-directory')
      return place(volume, storedFile(path, change.content, change.executable))
    case 'symlink':
      if (existing !== undefined) return failed('exists')
      return place(volume, { path, kind: 'symlink', target: change.target })
    case 'mkdir':
      if (existing?.kind === 'directory') return placed(volume)
      if (existing !== undefined) return failed('exists')
      return place(volume, { path, kind: 'directory' })
    case 'pipe':
      if (existing !== undefined) return failed('exists')
      return place(volume, { path, kind: 'pipe' })
    case 'delete':
      if (existing === undefined) return failed('not-found')
      return placed(without(volume, path))
  }
}
