import { afterAll, assert, beforeAll, describe, expect, it } from 'vitest'

import type { Change, Selection, TreeEntry, TreeJson } from '../types'
import { createMemoryFiles, type MemoryFiles } from './index'

const EVERYTHING: Selection = { root: '', include: [], exclude: [] }

describe('a pipe change at a free path', () => {
  let files: MemoryFiles

  beforeAll(() => {
    const created = createMemoryFiles({ entries: [{ path: 'taken', kind: 'directory' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
  })

  it('a pipe change makes a named pipe at a free path, answered as applied', async () => {
    expect(await files.apply([{ kind: 'pipe', path: 'run/events' }])).toEqual([{ kind: 'applied' }])
  })
})

describe('the state after a pipe change at a free path and one at a path that exists', () => {
  let files: MemoryFiles

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [{ path: 'taken', kind: 'directory' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    await files.apply([{ kind: 'pipe', path: 'run/events' }])
    await files.apply([{ kind: 'pipe', path: 'taken' }])
  })

  it('a pipe change makes a named pipe at a free path and fails on a path that exists, so the state holds the new pipe beside the path that exists', () => {
    expect(files.state()).toEqual({
      entries: [
        { path: 'run/events', kind: 'pipe' },
        { path: 'taken', kind: 'directory' },
      ],
    })
  })
})

describe('a named pipe with a reader', () => {
  const reading = new AbortController()
  let files: MemoryFiles

  beforeAll(() => {
    const created = createMemoryFiles({ entries: [{ path: 'events', kind: 'pipe' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    files.readLines('events', { signal: reading.signal })
  })

  afterAll(() => {
    reading.abort()
  })

  it.each(['first', 'second'])('lines written while a reader holds the pipe are each answered as written: %s', async line => {
    expect(await files.writeLine('events', line)).toEqual({ kind: 'written' })
  })
})

describe('a named pipe without a reader', () => {
  let files: MemoryFiles

  beforeAll(() => {
    const created = createMemoryFiles({ entries: [{ path: 'events', kind: 'pipe' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
  })

  it('a write with no reader resolves no-reader at once', async () => {
    expect(await files.writeLine('events', 'lost')).toEqual({ kind: 'no-reader' })
  })
})

describe('a snapshot of a tree with a named pipe', () => {
  let entries: readonly TreeEntry[]

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [{ path: 'run/events', kind: 'pipe' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    const snapshot = await created.files.snapshot(EVERYTHING)
    assert(snapshot.kind === 'snapshot', 'the snapshot failed')
    entries = snapshot.tree.entries
  })

  it('a snapshot lists a named pipe as a pipe entry', () => {
    expect(entries).toEqual([{ path: 'run/events', kind: 'pipe' }])
  })
})

it('createMemoryFiles rejects a duplicate path, returning a failure naming a path its initial tree gives by two entries', () => {
  expect(
    createMemoryFiles({
      entries: [
        { path: 'a', kind: 'file', content: 'YQ==', executable: false, links: 1 },
        { path: 'a', kind: 'symlink', target: 'b' },
      ],
    }),
  ).toEqual({ kind: 'duplicate-path', path: 'a' })
})

it('createMemoryFiles rejects a non-empty directory, returning a failure naming a directory entry of its initial tree that has an entry beneath it', () => {
  expect(
    createMemoryFiles({
      entries: [
        { path: 'a', kind: 'directory' },
        { path: 'a/c', kind: 'symlink', target: '../b' },
      ],
    }),
  ).toEqual({ kind: 'non-empty-directory', path: 'a' })
})

const SETUP: TreeJson = {
  entries: [
    { path: 'src/b.ts', kind: 'file', content: 'Yg==', executable: false, links: 1 },
    { path: 'src/a.ts', kind: 'file', content: 'YQ==', executable: false, links: 1 },
    { path: 'src/a.spec.ts', kind: 'file', content: 'c3BlYw==', executable: false, links: 1 },
    { path: 'bin/run', kind: 'file', content: 'IyE=', executable: true, links: 1 },
    { path: 'link', kind: 'symlink', target: 'src/a.ts' },
    { path: 'empty', kind: 'directory' },
  ],
}

describe('the snapshots of a tree with files, a symlink and an empty directory', () => {
  let everything: readonly TreeEntry[]
  let selected: readonly TreeEntry[]

  beforeAll(async () => {
    const created = createMemoryFiles(SETUP)
    assert(created.kind === 'files', 'the initial tree is refused')
    const whole = await created.files.snapshot(EVERYTHING)
    assert(whole.kind === 'snapshot', 'the snapshot of every entry failed')
    everything = whole.tree.entries
    const part = await created.files.snapshot({ root: 'src', include: ['*.ts'], exclude: ['*.spec.ts'] })
    assert(part.kind === 'snapshot', 'the snapshot of the selection failed')
    selected = part.tree.entries
  })

  it('the memory files snapshot lists every entry sorted by path, with only empty directories listed', () => {
    expect(everything.map(entry => `${entry.kind} ${entry.path}`)).toEqual([
      'file bin/run',
      'directory empty',
      'symlink link',
      'file src/a.spec.ts',
      'file src/a.ts',
      'file src/b.ts',
    ])
  })

  it('the memory files snapshot selects under its root by include and exclude patterns relative to that root', () => {
    expect(selected.map(entry => entry.path)).toEqual(['src/a.ts', 'src/b.ts'])
  })
})

describe('the memory files apply', () => {
  let changes: readonly Change[]
  let files: MemoryFiles
  let entries: readonly TreeEntry[]

  beforeAll(async () => {
    changes = [
      { kind: 'write', path: 'out/new.txt', content: new TextEncoder().encode('new'), executable: false },
      { kind: 'move', from: 'src/b.ts', to: 'lib/b.ts' },
      { kind: 'delete', path: 'bin' },
      { kind: 'mkdir', path: 'empty' },
    ]
    const created = createMemoryFiles(SETUP)
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    const changed = createMemoryFiles(SETUP)
    assert(changed.kind === 'files', 'the initial tree is refused')
    await changed.files.apply(changes)
    const snapshot = await changed.files.snapshot(EVERYTHING)
    assert(snapshot.kind === 'snapshot', 'the snapshot failed')
    entries = snapshot.tree.entries
  })

  it('the memory files apply answers each change as applied', async () => {
    expect(await files.apply(changes)).toEqual([{ kind: 'applied' }, { kind: 'applied' }, { kind: 'applied' }, { kind: 'applied' }])
  })

  it('the memory files apply applies each change in order and shows it in the next snapshot', () => {
    expect(entries.map(entry => entry.path)).toEqual(['empty', 'lib/b.ts', 'link', 'out/new.txt', 'src/a.spec.ts', 'src/a.ts'])
  })
})

describe('a snapshot after a write into a directory that a mkdir made', () => {
  let entries: readonly TreeEntry[]

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    await created.files.apply([
      { kind: 'mkdir', path: 'a' },
      { kind: 'write', path: 'a/b', content: new TextEncoder().encode('b'), executable: false },
    ])
    const snapshot = await created.files.snapshot(EVERYTHING)
    assert(snapshot.kind === 'snapshot', 'the snapshot failed')
    entries = snapshot.tree.entries
  })

  it('the memory files snapshot holds no non-empty directory: after mkdir a and write a/b it lists a/b only', () => {
    expect(entries.map(entry => entry.path)).toEqual(['a/b'])
  })
})
