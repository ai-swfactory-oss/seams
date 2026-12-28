import { decodeBase64, encodeBase64 } from '@ai-swfactory-oss/bytes'

import { withoutDuplicatePath } from './domain/duplicate-path'
import { normalisePath, withoutNonEmptyDirectory } from './paths'
import { all, err, flatMap, map, mapErr, ok, type Result } from './result'
import type {
  Change,
  ChangeJson,
  InvalidContent,
  MalformedChangesJson,
  MalformedTreeJson,
  Tree,
  TreeEntry,
  TreeEntryJson,
  TreeJson,
  TreeRefusal,
} from './types'

export const treeToJson = (tree: Tree): TreeJson => ({
  entries: tree.entries.map(entry =>
    entry.kind === 'file'
      ? { path: entry.path, kind: 'file', content: encodeBase64(entry.content), executable: entry.executable, links: entry.links }
      : entry,
  ),
})

const contentOf = (path: string, content: string): Result<Uint8Array, InvalidContent> =>
  mapErr((): InvalidContent => ({ kind: 'invalid-content', path }))(decodeBase64(content))

const entryFromJson = (entry: TreeEntryJson): Result<TreeEntry, InvalidContent> => {
  if (entry.kind !== 'file') return ok(entry)
  const { path, executable, links } = entry
  return flatMap((content: Uint8Array): Result<TreeEntry, InvalidContent> => ok({ path, kind: 'file', content, executable, links }))(
    contentOf(path, entry.content),
  )
}

export const treeFromJson = (json: TreeJson): Result<Tree, TreeRefusal> => {
  const unique = withoutDuplicatePath(json.entries)
  if (!unique.ok) return unique
  const filled = withoutNonEmptyDirectory(json.entries)
  if (!filled.ok) return filled
  return map((entries: TreeEntry[]): Tree => ({ entries }))(all(json.entries.map(entryFromJson)))
}

export const changesToJson = (changes: readonly Change[]): ChangeJson[] =>
  changes.map(change => (change.kind === 'write' ? { ...change, content: encodeBase64(change.content) } : change))

const changeFromJson = (change: ChangeJson): Result<Change, InvalidContent> => {
  if (change.kind !== 'write') return ok(change)
  const { path, executable } = change
  return flatMap((content: Uint8Array): Result<Change, InvalidContent> => ok({ kind: 'write', path, content, executable }))(
    contentOf(path, change.content),
  )
}

export const changesFromJson = (json: readonly ChangeJson[]): Result<Change[], InvalidContent> => all(json.map(changeFromJson))

const CHANGE_KINDS: readonly ChangeJson['kind'][] = ['write', 'symlink', 'delete', 'move', 'link', 'mkdir', 'pipe']

const changeKindOf = (kind: unknown, at: string): Result<ChangeJson['kind'], MalformedChangesJson> => {
  const known = CHANGE_KINDS.find(each => each === kind)
  return known === undefined ? err({ kind: 'malformed-changes-json', at }) : ok(known)
}

const entryPathOf = (path: unknown, at: string): Result<string, MalformedTreeJson> => {
  const malformed = err<MalformedTreeJson>({ kind: 'malformed-tree-json', at })
  if (typeof path !== 'string' || path === '') return malformed
  const normalised = normalisePath(path)
  return normalised.ok && normalised.value === path ? ok(path) : malformed
}

const linkCountOf = (links: unknown, at: string): Result<number, MalformedTreeJson> =>
  typeof links === 'number' && Number.isInteger(links) && links >= 1 ? ok(links) : err({ kind: 'malformed-tree-json', at })

const entryJsonOf = (value: unknown, at: string): Result<TreeEntryJson, MalformedTreeJson> => {
  const malformed = err<MalformedTreeJson>({ kind: 'malformed-tree-json', at })
  if (typeof value !== 'object' || value === null || !('path' in value) || !('kind' in value)) return malformed
  const entryPath = entryPathOf(value.path, at)
  if (!entryPath.ok) return entryPath
  const path = entryPath.value
  const { kind } = value
  if (kind === 'directory' || kind === 'pipe') return ok({ path, kind })
  if (kind === 'symlink')
    return 'target' in value && typeof value.target === 'string' ? ok({ path, kind, target: value.target }) : malformed
  if (kind !== 'file' || !('content' in value) || !('executable' in value) || !('links' in value)) return malformed
  const { content, executable } = value
  const links = linkCountOf(value.links, at)
  if (!links.ok) return links
  return typeof content === 'string' && typeof executable === 'boolean'
    ? ok({ path, kind, content, executable, links: links.value })
    : malformed
}

interface MissingText {
  readonly kind: 'missing-text'
  readonly key: string
}

const textOf = (field: unknown, key: string): Result<string, MissingText> =>
  typeof field === 'string' ? ok(field) : err({ kind: 'missing-text', key })

const flagOf = (field: unknown, at: string): Result<boolean, MalformedChangesJson> =>
  typeof field === 'boolean' ? ok(field) : err({ kind: 'malformed-changes-json', at })

const changeJsonOf = (value: unknown, at: string): Result<ChangeJson, MalformedChangesJson> => {
  const malformed = err<MalformedChangesJson>({ kind: 'malformed-changes-json', at })
  if (typeof value !== 'object' || value === null || !('kind' in value)) return malformed
  const changeKind = changeKindOf(value.kind, at)
  if (!changeKind.ok) return changeKind
  const kind = changeKind.value
  const path = textOf('path' in value ? value.path : null, 'path')
  const from = textOf('from' in value ? value.from : null, 'from')
  const to = textOf('to' in value ? value.to : null, 'to')
  switch (kind) {
    case 'move':
      return from.ok && to.ok ? ok({ kind: 'move', from: from.value, to: to.value }) : malformed
    case 'link':
      return from.ok && to.ok ? ok({ kind: 'link', from: from.value, to: to.value }) : malformed
    case 'delete':
      return path.ok ? ok({ kind: 'delete', path: path.value }) : malformed
    case 'mkdir':
      return path.ok ? ok({ kind: 'mkdir', path: path.value }) : malformed
    case 'pipe':
      return path.ok ? ok({ kind: 'pipe', path: path.value }) : malformed
    case 'symlink': {
      const target = textOf('target' in value ? value.target : null, 'target')
      return path.ok && target.ok ? ok({ kind: 'symlink', path: path.value, target: target.value }) : malformed
    }
    case 'write': {
      const content = textOf('content' in value ? value.content : null, 'content')
      const executable = flagOf('executable' in value ? value.executable : null, at)
      return path.ok && content.ok && executable.ok
        ? ok({ kind: 'write', path: path.value, content: content.value, executable: executable.value })
        : malformed
    }
  }
}

export const parseChangesJson = (value: unknown): Result<ChangeJson[], MalformedChangesJson> =>
  Array.isArray(value)
    ? all(value.map((raw: unknown, index: number) => changeJsonOf(raw, `[${String(index)}]`)))
    : err({ kind: 'malformed-changes-json', at: '' })

export const parseTreeJson = (value: unknown): Result<TreeJson, MalformedTreeJson> => {
  if (typeof value !== 'object' || value === null || !('entries' in value) || !Array.isArray(value.entries)) {
    return err({ kind: 'malformed-tree-json', at: '' })
  }
  return map((entries: TreeEntryJson[]): TreeJson => ({ entries }))(
    all(value.entries.map((raw: unknown, index: number) => entryJsonOf(raw, `entries[${String(index)}]`))),
  )
}
