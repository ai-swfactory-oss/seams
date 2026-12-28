import { beforeAll, describe, expect, it } from 'vitest'

import { contentIntegrity, treeDigest } from './digest'
import type { Tree } from './types'

const FILES_ONLY_DIGEST = 'sha256-45e6f8d59d5513697e67e490c37251223487993372f25dd8475f6b2df5aeb74d'

describe('the digest of a Tree', () => {
  let abc: Uint8Array
  let nothing: Uint8Array
  let filesOnly: Tree
  let filesInAnotherOrder: Tree
  let filesWithOtherLinkCounts: Tree
  let withLinkAndEmptyDirectory: Tree
  let withAnotherTarget: Tree
  let withAnotherDirectoryPath: Tree
  let withoutTheExecutableFlag: Tree

  beforeAll(() => {
    abc = new TextEncoder().encode('abc')
    nothing = new Uint8Array()
    filesOnly = {
      entries: [
        { path: 'index.html', kind: 'file', content: abc, executable: true, links: 1 },
        { path: 'about/index.html', kind: 'file', content: nothing, executable: false, links: 1 },
        { path: 'README', kind: 'file', content: abc, executable: false, links: 1 },
      ],
    }
    filesInAnotherOrder = {
      entries: [
        { path: 'README', kind: 'file', content: abc, executable: false, links: 1 },
        { path: 'about/index.html', kind: 'file', content: nothing, executable: false, links: 1 },
        { path: 'index.html', kind: 'file', content: abc, executable: true, links: 1 },
      ],
    }
    filesWithOtherLinkCounts = {
      entries: [
        { path: 'index.html', kind: 'file', content: abc, executable: true, links: 2 },
        { path: 'about/index.html', kind: 'file', content: nothing, executable: false, links: 3 },
        { path: 'README', kind: 'file', content: abc, executable: false, links: 4 },
      ],
    }
    withLinkAndEmptyDirectory = {
      entries: [
        { path: 'run', kind: 'file', content: abc, executable: true, links: 1 },
        { path: 'link', kind: 'symlink', target: 'run' },
        { path: 'empty', kind: 'directory' },
      ],
    }
    withAnotherTarget = {
      entries: [
        { path: 'run', kind: 'file', content: abc, executable: true, links: 1 },
        { path: 'link', kind: 'symlink', target: 'other' },
        { path: 'empty', kind: 'directory' },
      ],
    }
    withAnotherDirectoryPath = {
      entries: [
        { path: 'run', kind: 'file', content: abc, executable: true, links: 1 },
        { path: 'link', kind: 'symlink', target: 'run' },
        { path: 'vacant', kind: 'directory' },
      ],
    }
    withoutTheExecutableFlag = {
      entries: [
        { path: 'run', kind: 'file', content: abc, executable: false, links: 1 },
        { path: 'link', kind: 'symlink', target: 'run' },
        { path: 'empty', kind: 'directory' },
      ],
    }
  })

  it('a Tree has one digest: each file content gets its sha256 integrity', async () => {
    expect(await contentIntegrity(abc)).toBe('sha256-ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('an empty file content gets its sha256 integrity', async () => {
    expect(await contentIntegrity(nothing)).toBe('sha256-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })

  it('a Tree of files only digests to the pinned digest of its executable-marked lines in code-unit path order', async () => {
    expect(await treeDigest(filesOnly)).toBe(FILES_ONLY_DIGEST)
  })

  it('a Tree with a symlink and an empty directory digests to the pinned digest of their lines among the file lines', async () => {
    expect(await treeDigest(withLinkAndEmptyDirectory)).toBe('sha256-0622b9176e169395daa6f13c06d2898e2ba6233fc95d75a94d1491d8202dc3ab')
  })

  it("a Tree's digest changes when a symlink target changes", async () => {
    expect(await treeDigest(withAnotherTarget)).toBe('sha256-1b1c11e4766d630940c1b1f3e545afb121dc4b528c6d677cced42488926fb6b9')
  })

  it("a Tree's digest changes when a directory path changes", async () => {
    expect(await treeDigest(withAnotherDirectoryPath)).toBe('sha256-6b5314ba6b55e49021b9705099cbb332d078cb1caeec089fa9454d063f4c1880')
  })

  it("a Tree's digest changes when an executable flag changes", async () => {
    expect(await treeDigest(withoutTheExecutableFlag)).toBe('sha256-ae7b10b36a397831e3e94265850b932e51b7aa5a764115b10e4049f2bb1ec1a5')
  })

  it('a Tree gives the same digest for the same entries in another order', async () => {
    expect(await treeDigest(filesInAnotherOrder)).toBe(FILES_ONLY_DIGEST)
  })

  it("a tree's digest does not depend on its files' link counts", async () => {
    expect(await treeDigest(filesWithOtherLinkCounts)).toBe(FILES_ONLY_DIGEST)
  })
})
