import type { Tree } from '@ai-swfactory-oss/files'
import { treeDigest } from '@ai-swfactory-oss/files/generate'
import { createMemoryFiles, type MemoryFiles } from '@ai-swfactory-oss/files/memory'
import { assert, beforeAll, describe, expect, it } from 'vitest'

import { createContentStoreSdk } from './content-store'
import type { ContentStore } from './types'

const EMPTY_TREE_DIGEST = 'sha256-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

const TREE: Tree = {
  entries: [
    { path: 'bin/run', kind: 'file', content: new TextEncoder().encode('#!'), executable: true, links: 1 },
    { path: 'empty', kind: 'directory' },
    { path: 'link', kind: 'symlink', target: 'src/a.ts' },
    { path: 'src/a.ts', kind: 'file', content: new TextEncoder().encode('a'), executable: false, links: 1 },
  ],
}

describe('creating a content store', () => {
  let files: MemoryFiles

  beforeAll(() => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
  })

  it.each(['../x', '/abs'])('creating a content store on memory files refuses the root %s as data naming that root', root => {
    expect(createContentStoreSdk({ root }, { files })).toEqual({ kind: 'refused', reason: 'invalid-root', root })
  })
})

describe('a store over empty files', () => {
  let store: ContentStore
  let one: Uint8Array
  let two: Uint8Array
  let neverPut: string

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    const opened = createContentStoreSdk({ root: 'store' }, { files: created.files })
    assert(!('kind' in opened), 'expected a content store')
    store = opened
    one = new TextEncoder().encode('one')
    two = new TextEncoder().encode('two')
    neverPut = await treeDigest(TREE)
  })

  it('put refuses a tree with an entry path not in normal form', async () => {
    expect(await store.put({ entries: [{ path: '/x', kind: 'file', content: one, executable: false, links: 1 }] })).toEqual({
      kind: 'refused',
      reason: 'path-not-normal',
      path: '/x',
    })
  })

  it('put refuses a tree with a duplicate path', async () => {
    expect(
      await store.put({
        entries: [
          { path: 'a', kind: 'file', content: one, executable: false, links: 1 },
          { path: 'a', kind: 'file', content: two, executable: false, links: 1 },
        ],
      }),
    ).toEqual({ kind: 'refused', reason: 'duplicate-path', path: 'a' })
  })

  it('put refuses a tree whose entries are not in path order', async () => {
    expect(
      await store.put({
        entries: [
          { path: 'b', kind: 'file', content: one, executable: false, links: 1 },
          { path: 'a', kind: 'file', content: two, executable: false, links: 1 },
        ],
      }),
    ).toEqual({ kind: 'refused', reason: 'out-of-order', path: 'a' })
  })

  it('put refuses a tree with a directory entry that has entries beneath it', async () => {
    expect(
      await store.put({
        entries: [
          { path: 'd', kind: 'directory' },
          { path: 'd/a', kind: 'file', content: one, executable: false, links: 1 },
        ],
      }),
    ).toEqual({ kind: 'refused', reason: 'non-empty-directory', path: 'd' })
  })

  it('put refuses a tree with an entry beneath a file', async () => {
    expect(
      await store.put({
        entries: [
          { path: 'f', kind: 'file', content: one, executable: false, links: 1 },
          { path: 'f/a', kind: 'file', content: two, executable: false, links: 1 },
        ],
      }),
    ).toEqual({ kind: 'refused', reason: 'not-a-directory', path: 'f' })
  })

  it('get on memory files returns missing for a digest never put', async () => {
    expect(await store.get(neverPut)).toEqual({ kind: 'missing' })
  })
})

describe('the files after a refused put', () => {
  let files: MemoryFiles

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    const store = createContentStoreSdk({ root: 'store' }, { files })
    assert(!('kind' in store), 'expected a content store')
    await store.put({ entries: [{ path: '/x', kind: 'file', content: new TextEncoder().encode('x'), executable: false, links: 1 }] })
  })

  it('put writes nothing for a tree with an entry path not in normal form', () => {
    expect(files.state()).toEqual({ entries: [] })
  })
})

describe('a tree with content after its put', () => {
  let store: ContentStore
  let digest: string

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    const opened = createContentStoreSdk({ root: 'store' }, { files: created.files })
    assert(!('kind' in opened), 'expected a content store')
    store = opened
    await store.put(TREE)
    digest = await treeDigest(TREE)
  })

  it('gets back the tree it put, by its digest', async () => {
    expect(await store.get(digest)).toStrictEqual({
      kind: 'tree',
      tree: {
        entries: [
          { path: 'bin/run', kind: 'file', content: new Uint8Array([35, 33]), executable: true, links: 1 },
          { path: 'empty', kind: 'directory' },
          { path: 'link', kind: 'symlink', target: 'src/a.ts' },
          { path: 'src/a.ts', kind: 'file', content: new Uint8Array([97]), executable: false, links: 1 },
        ],
      },
    })
  })
})

describe('a digest folder that does not hold its whole tree', () => {
  let partWay: ContentStore
  let changed: ContentStore
  let digest: string

  beforeAll(async () => {
    digest = await treeDigest(TREE)
    const started = createMemoryFiles({ entries: [{ path: `store/${digest}/link`, kind: 'symlink', target: 'src/a.ts' }] })
    assert(started.kind === 'files', 'the initial tree is refused')
    const overStarted = createContentStoreSdk({ root: 'store' }, { files: started.files })
    assert(!('kind' in overStarted), 'expected a content store')
    partWay = overStarted
    const empty = createMemoryFiles({ entries: [] })
    assert(empty.kind === 'files', 'the initial tree is refused')
    const overEmpty = createContentStoreSdk({ root: 'store' }, { files: empty.files })
    assert(!('kind' in overEmpty), 'expected a content store')
    await overEmpty.put(TREE)
    await empty.files.apply([
      { kind: 'write', path: `store/${digest}/src/a.ts`, content: new TextEncoder().encode('changed'), executable: false },
    ])
    changed = overEmpty
  })

  it('get answers missing for a digest folder a put left part-way', async () => {
    expect(await partWay.get(digest)).toEqual({ kind: 'missing' })
  })

  it('get on memory files returns missing for a digest whose stored tree no longer digests to it', async () => {
    expect(await changed.get(digest)).toEqual({ kind: 'missing' })
  })
})

describe('a file or a symlink at the digest of an empty tree', () => {
  let overFile: ContentStore
  let overSymlink: ContentStore

  beforeAll(() => {
    const file = createMemoryFiles({
      entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'file', content: '', executable: false, links: 1 }],
    })
    assert(file.kind === 'files', 'the initial tree is refused')
    const fileStore = createContentStoreSdk({ root: 'store' }, { files: file.files })
    assert(!('kind' in fileStore), 'expected a content store')
    overFile = fileStore
    const symlink = createMemoryFiles({ entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'symlink', target: 'elsewhere' }] })
    assert(symlink.kind === 'files', 'the initial tree is refused')
    const symlinkStore = createContentStoreSdk({ root: 'store' }, { files: symlink.files })
    assert(!('kind' in symlinkStore), 'expected a content store')
    overSymlink = symlinkStore
  })

  it('get answers missing for a file at the digest of an empty tree', async () => {
    expect(await overFile.get(EMPTY_TREE_DIGEST)).toEqual({ kind: 'missing' })
  })

  it('get answers missing for a symlink at the digest of an empty tree', async () => {
    expect(await overSymlink.get(EMPTY_TREE_DIGEST)).toEqual({ kind: 'missing' })
  })
})

describe('an empty tree put over a file at its digest', () => {
  let files: MemoryFiles
  let store: ContentStore

  beforeAll(async () => {
    const created = createMemoryFiles({
      entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'file', content: '', executable: false, links: 1 }],
    })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    const opened = createContentStoreSdk({ root: 'store' }, { files })
    assert(!('kind' in opened), 'expected a content store')
    store = opened
    await store.put({ entries: [] })
  })

  it('put replaces a file at the digest of an empty tree with the digest folder', () => {
    expect(files.state()).toEqual({ entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'directory' }] })
  })

  it('put then get agree on an empty tree over a file at its digest', async () => {
    expect(await store.get(EMPTY_TREE_DIGEST)).toEqual({ kind: 'tree', tree: { entries: [] } })
  })
})

describe('an empty tree put over a symlink at its digest', () => {
  let files: MemoryFiles
  let store: ContentStore

  beforeAll(async () => {
    const created = createMemoryFiles({ entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'symlink', target: 'elsewhere' }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
    const opened = createContentStoreSdk({ root: 'store' }, { files })
    assert(!('kind' in opened), 'expected a content store')
    store = opened
    await store.put({ entries: [] })
  })

  it('put replaces a symlink at the digest of an empty tree with the digest folder', () => {
    expect(files.state()).toEqual({ entries: [{ path: `store/${EMPTY_TREE_DIGEST}`, kind: 'directory' }] })
  })

  it('put then get agree on an empty tree over a symlink at its digest', async () => {
    expect(await store.get(EMPTY_TREE_DIGEST)).toEqual({ kind: 'tree', tree: { entries: [] } })
  })
})

describe('a store whose root is a file', () => {
  let store: ContentStore
  let tree: Tree

  beforeAll(() => {
    const created = createMemoryFiles({ entries: [{ path: 'store', kind: 'file', content: '', executable: false, links: 1 }] })
    assert(created.kind === 'files', 'the initial tree is refused')
    const opened = createContentStoreSdk({ root: 'store' }, { files: created.files })
    assert(!('kind' in opened), 'expected a content store')
    store = opened
    tree = TREE
  })

  it('put on memory files returns the failure as data when the files port refuses to write under the root', async () => {
    expect(await store.put(tree)).toEqual({ kind: 'failed', reason: 'not-a-directory' })
  })
})
