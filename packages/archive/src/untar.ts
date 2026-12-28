import { normalisePath, type TreeEntry, treeOfEntries } from '@ai-swfactory-oss/files'
import { err, fromThrowing, ok, type Result } from '@ai-swfactory-oss/fp'

import { BLOCK, NAME, PREFIX, type TarTypeFlag } from './tar-format'
import type { ListedEntry, MalformedTar, TarFailure, TooManyEntries, Unpacked } from './types'

const decoder = new TextDecoder('utf-8', { fatal: true })

interface RawEntry {
  readonly path: string
  readonly kind: ListedEntry['kind']
  readonly executable: boolean
  readonly target: string
  readonly content: Uint8Array
}

type Read = { readonly kind: 'entries'; readonly entries: readonly RawEntry[] } | MalformedTar | TooManyEntries

const failure = (reason: TarFailure, offset: number): MalformedTar => ({ kind: 'malformed', reason, offset })

interface NotUtf8 {
  readonly kind: 'not-utf8'
}

const NOT_UTF8: NotUtf8 = { kind: 'not-utf8' }

const text = (bytes: Uint8Array): Result<string, NotUtf8> => {
  const end = bytes.indexOf(0)
  return fromThrowing(
    () => decoder.decode(end === -1 ? bytes : bytes.subarray(0, end)),
    (): NotUtf8 => NOT_UTF8,
  )
}

const numberAt = (block: Uint8Array, at: number, width: number): number | undefined => {
  const field = new TextDecoder()
    .decode(block.subarray(at, at + width))
    .replace(/[\0 ]+$/u, '')
    .replace(/^ +/u, '')
  if (field === '') return 0
  return /^[0-7]+$/u.test(field) ? Number.parseInt(field, 8) : undefined
}

const checksumOf = (block: Uint8Array): number =>
  block.reduce((total, byte, index) => total + (index >= 148 && index < 156 ? 0x20 : byte), 0)

const isZero = (block: Uint8Array): boolean => block.every(byte => byte === 0)

type TarRole =
  | { readonly kind: 'entry'; readonly entry: ListedEntry['kind'] }
  | { readonly kind: 'pax' }
  | { readonly kind: 'long-path' }
  | { readonly kind: 'long-target' }
  | { readonly kind: 'global' }

const KINDS: Readonly<Record<TarTypeFlag, TarRole>> = {
  '0': { kind: 'entry', entry: 'file' },
  '\0': { kind: 'entry', entry: 'file' },
  '7': { kind: 'entry', entry: 'file' },
  '2': { kind: 'entry', entry: 'symlink' },
  '5': { kind: 'entry', entry: 'directory' },
  '6': { kind: 'entry', entry: 'pipe' },
  x: { kind: 'pax' },
  L: { kind: 'long-path' },
  K: { kind: 'long-target' },
  g: { kind: 'global' },
}

const FLAGS: readonly TarTypeFlag[] = ['0', '\0', '7', '2', '5', '6', 'x', 'L', 'K', 'g']

const typeFlagOf = (type: string, offset: number): Result<TarTypeFlag, MalformedTar> => {
  const flag = FLAGS.find(each => each === type)
  return flag === undefined ? err(failure('unsupported-entry-type', offset)) : ok(flag)
}

const paxOf = (data: Uint8Array): ReadonlyMap<string, string> | undefined => {
  const records = new Map<string, string>()
  let at = 0
  while (at < data.length) {
    const space = data.indexOf(0x20, at)
    if (space === -1) return undefined
    const length = Number.parseInt(new TextDecoder().decode(data.subarray(at, space)), 10)
    if (!Number.isInteger(length) || length <= space - at || at + length > data.length || data[at + length - 1] !== 0x0a) return undefined
    const record = text(data.subarray(space + 1, at + length - 1))
    if (!record.ok) return undefined
    const equals = record.value.indexOf('=')
    if (equals <= 0) return undefined
    records.set(record.value.slice(0, equals), record.value.slice(equals + 1))
    at += length
  }
  return records
}

type Override = { readonly kind: 'none' } | { readonly kind: 'set'; readonly value: string }

interface Pending {
  readonly path: Override
  readonly target: Override
}

const NONE: Override = { kind: 'none' }

const NOTHING_PENDING: Pending = { path: NONE, target: NONE }

const overrideOf = (records: ReadonlyMap<string, string>, key: string, before: Override): Override => {
  const value = records.get(key)
  return value === undefined ? before : { kind: 'set', value }
}

const overridden = (override: Override, fromHeader: () => Result<string, NotUtf8>): Result<string, NotUtf8> =>
  override.kind === 'set' ? ok(override.value) : fromHeader()

const headerPath = (block: Uint8Array): Result<string, NotUtf8> => {
  const name = text(block.subarray(0, NAME))
  const prefix = text(block.subarray(345, 345 + PREFIX))
  if (!name.ok) return name
  if (!prefix.ok) return prefix
  return ok(prefix.value === '' ? name.value : `${prefix.value}/${name.value}`)
}

export const readTar = (bytes: Uint8Array, maxEntries: number): Read => {
  const entries: RawEntry[] = []
  let pending = NOTHING_PENDING
  let offset = 0
  for (;;) {
    if (offset + BLOCK > bytes.length) return failure('truncated', offset)
    const block = bytes.subarray(offset, offset + BLOCK)
    if (isZero(block)) {
      return pending.path.kind === 'none' && pending.target.kind === 'none' ? { kind: 'entries', entries } : failure('truncated', offset)
    }
    if (numberAt(block, 148, 8) !== checksumOf(block)) return failure('bad-checksum', offset)
    const magic = text(block.subarray(257, 262))
    if (!magic.ok || magic.value !== 'ustar') return failure('not-ustar', offset)
    const size = numberAt(block, 124, 12)
    const mode = numberAt(block, 100, 8)
    if (size === undefined || mode === undefined) return failure('bad-number', offset)
    const dataStart = offset + BLOCK
    const next = dataStart + Math.ceil(size / BLOCK) * BLOCK
    if (next > bytes.length) return failure('truncated', offset)
    const data = bytes.subarray(dataStart, dataStart + size)
    const type = String.fromCharCode(block[156] ?? 0)
    const flag = typeFlagOf(type, offset)
    if (!flag.ok) return flag.error
    const role = KINDS[flag.value]
    switch (role.kind) {
      case 'pax': {
        const records = paxOf(data)
        if (records === undefined) return failure('bad-pax-record', offset)
        pending = { path: overrideOf(records, 'path', pending.path), target: overrideOf(records, 'linkpath', pending.target) }
        break
      }
      case 'long-path':
      case 'long-target': {
        const value = text(data)
        if (!value.ok) return failure('invalid-path', offset)
        const set: Override = { kind: 'set', value: value.value }
        pending = role.kind === 'long-path' ? { ...pending, path: set } : { ...pending, target: set }
        break
      }
      case 'global':
        break
      case 'entry': {
        const kind = role.entry
        const raw = overridden(pending.path, () => headerPath(block))
        const target = overridden(pending.target, () => text(block.subarray(157, 157 + NAME)))
        if (!raw.ok || !target.ok) return failure('invalid-path', offset)
        const path = normalisePath(raw.value)
        if (!path.ok || (path.value === '' && kind !== 'directory')) return failure('invalid-path', offset)
        if (path.value !== '') {
          if (entries.length >= maxEntries) return { kind: 'too-many-entries', limit: maxEntries }
          entries.push({
            path: path.value,
            kind,
            executable: (mode & 0o100) !== 0,
            target: kind === 'symlink' ? target.value : '',
            content: data,
          })
        }
        pending = NOTHING_PENDING
        break
      }
    }
    offset = next
  }
}

const treeEntryOf = ({ path, kind, executable, target, content }: RawEntry): TreeEntry => {
  switch (kind) {
    case 'file':
      return { path, kind, content, executable, links: 1 }
    case 'symlink':
      return { path, kind, target }
    case 'directory':
    case 'pipe':
      return { path, kind }
  }
}

export const unpackTar = (bytes: Uint8Array): Unpacked => {
  const read = readTar(bytes, Number.POSITIVE_INFINITY)
  if (read.kind === 'malformed') return read
  if (read.kind !== 'entries') return failure('truncated', 0)
  const holders = new Set(
    read.entries.flatMap(entry => {
      const parts = entry.path.split('/').slice(0, -1)
      return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
    }),
  )
  const latest = new Map(read.entries.map(entry => [entry.path, entry]))
  const entries = [...latest.values()].filter(entry => entry.kind !== 'directory' || !holders.has(entry.path)).map(treeEntryOf)
  const checked = treeOfEntries(entries)
  return checked.kind === 'tree' ? checked : failure('not-a-directory', 0)
}

export const listedOf = (entries: readonly RawEntry[]): ListedEntry[] =>
  entries.map(({ path, kind, content }) => ({ path, kind, size: content.length }))
