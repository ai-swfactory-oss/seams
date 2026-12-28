import { beforeAll, describe, expect, it } from 'vitest'

import { escapeGlob, joinPath, normalisePath, treeOfEntries } from './paths'
import type { TreeEntry } from './types'

describe('treeOfEntries over entries with a file', () => {
  let entries: readonly TreeEntry[]

  beforeAll(() => {
    entries = [
      { path: 'x/y', kind: 'file', content: new TextEncoder().encode('y'), executable: false, links: 1 },
      { path: 'x', kind: 'symlink', target: 'elsewhere' },
    ]
  })

  it('treeOfEntries names the first path that holds entries without being a directory', () => {
    expect(treeOfEntries(entries)).toEqual({ kind: 'not-a-directory', path: 'x' })
  })
})

it.each([
  ['a.txt', 'a.txt'],
  ['star*.txt', 'star\\*.txt'],
  ['what?.txt', 'what\\?.txt'],
  ['{a,b}.txt', '\\{a\\,b\\}.txt'],
  ['[x].txt', '\\[x\\].txt'],
  ['back\\slash.txt', 'back\\\\slash.txt'],
  ['dir*/sub{1,2}/x?.txt', 'dir\\*/sub\\{1\\,2\\}/x\\?.txt'],
])('escapeGlob puts a backslash before every glob character of %s', (path, pattern) => {
  expect(escapeGlob(path)).toBe(pattern)
})

it('joinPath puts a name inside a directory', () => {
  expect(joinPath('a/b', 'c')).toBe('a/b/c')
})

it('joinPath needs no separator for a name at the root', () => {
  expect(joinPath('', 'c')).toBe('c')
})

it.each(['a/../b', 'a\0b'])('normalisePath refuses climbing segments and NUL: %j', path => {
  expect(normalisePath(path)).toEqual({ ok: false, error: { kind: 'invalid-path', path } })
})

it('treeOfEntries rejects a non-empty directory, returning a failure naming a directory entry that has an entry beneath it', () => {
  expect(
    treeOfEntries([
      { path: 'a', kind: 'directory' },
      { path: 'a/c', kind: 'symlink', target: '../b' },
    ]),
  ).toEqual({ kind: 'non-empty-directory', path: 'a' })
})

it('treeOfEntries names the first non-empty directory in path order', () => {
  expect(
    treeOfEntries([
      { path: 'z', kind: 'directory' },
      { path: 'z/y', kind: 'directory' },
      { path: 'b', kind: 'directory' },
      { path: 'b/deep/leaf', kind: 'symlink', target: 'x' },
    ]),
  ).toEqual({ kind: 'non-empty-directory', path: 'b' })
})
