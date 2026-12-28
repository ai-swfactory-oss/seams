import { beforeAll, describe, expect, it } from 'vitest'

import generated from '../../tests/generated/node-results.json'
import type { TreeJson } from '../types'

type Results = (typeof generated)['cases'][number]['results']

const REAL_FOLDER: TreeJson = {
  entries: [
    { path: 'bin/run', kind: 'file', content: 'IyEvYmluL3NoCmVjaG8gcnVuCg==', executable: true, links: 1 },
    { path: 'empty', kind: 'directory' },
    { path: 'link', kind: 'symlink', target: 'src/a.ts' },
    { path: 'linked-dir', kind: 'symlink', target: 'src' },
    { path: 'src/a.spec.ts', kind: 'file', content: 'YSBzcGVjCg==', executable: false, links: 1 },
    { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
    { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
  ],
}

describe('a recorded snapshot of the node adapter', () => {
  let snapshots: readonly { readonly name: string; readonly snapshot: Results['snapshot'] }[]

  beforeAll(() => {
    snapshots = generated.cases.map(({ name, results }) => ({ name, snapshot: results.snapshot }))
  })

  it("the node adapter's snapshot of a real folder returns the selected files, symlinks and directories with their content and executable bit", () => {
    expect(snapshots.filter(entry => entry.name === 'snapshot of every entry')).toStrictEqual([
      { name: 'snapshot of every entry', snapshot: REAL_FOLDER },
    ])
  })

  it("the node adapter's snapshot under a root returns only the entries that its include and exclude patterns select", () => {
    expect(snapshots.filter(entry => entry.name === 'snapshot under a root by include and exclude patterns')).toStrictEqual([
      {
        name: 'snapshot under a root by include and exclude patterns',
        snapshot: {
          entries: [
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
            { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
          ],
        },
      },
    ])
  })

  it("the node adapter's snapshot of a root that is a symlink to a directory returns no entry", () => {
    expect(snapshots.filter(entry => entry.name === 'snapshot of a root that is a symlink to a directory')).toStrictEqual([
      { name: 'snapshot of a root that is a symlink to a directory', snapshot: { entries: [] } },
    ])
  })
})

describe('the recorded changes of the node adapter', () => {
  let changed: readonly { readonly name: string; readonly outcomes: Results['outcomes']; readonly after: Results['after'] }[]

  beforeAll(() => {
    changed = generated.cases.map(({ name, results }) => ({ name, outcomes: results.outcomes, after: results.after }))
  })

  it("the node adapter's apply performs each kind of change on the disk and answers each change's outcome", () => {
    expect(changed.filter(entry => entry.name === 'every kind of change applied')).toStrictEqual([
      {
        name: 'every kind of change applied',
        outcomes: [
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
          { kind: 'applied' },
        ],
        after: {
          entries: [
            { path: 'bin/run', kind: 'file', content: 'bm8gbG9uZ2VyIGV4ZWN1dGFibGUK', executable: false, links: 1 },
            { path: 'bin/tool', kind: 'file', content: 'IyEvYmluL3NoCg==', executable: true, links: 1 },
            { path: 'c.ts', kind: 'file', content: 'Ywo=', executable: false, links: 1 },
            { path: 'lib/moved/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
            { path: 'link', kind: 'file', content: 'YSBmaWxlIHdoZXJlIHRoZSBzeW1saW5rIHdhcwo=', executable: false, links: 1 },
            { path: 'links/to-b', kind: 'symlink', target: '../src/deep/b.ts' },
            { path: 'made/here', kind: 'directory' },
            { path: 'new/nested', kind: 'directory' },
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAzCg==', executable: false, links: 1 },
          ],
        },
      },
    ])
  })

  it.each([
    ['an absolute path fails, and the change after it is skipped', 'invalid-path'],
    ['a path that leaves the root fails, and the change after it is skipped', 'invalid-path'],
    ['the root itself fails, and the change after it is skipped', 'invalid-path'],
    ['a delete of a missing path fails, and the change after it is skipped', 'not-found'],
    ['a symlink over an existing file fails, and the change after it is skipped', 'exists'],
    ['a mkdir over an existing file fails, and the change after it is skipped', 'exists'],
    ['a write over a directory fails, and the change after it is skipped', 'is-a-directory'],
    ['a write under a file fails, and the change after it is skipped', 'not-a-directory'],
    ['a write under a symlink to a directory fails, and the change after it is skipped', 'not-a-directory'],
    ['a move into itself fails, and the change after it is skipped', 'invalid-path'],
    ['a move of a missing path fails, and the change after it is skipped', 'not-found'],
    ['a move onto an existing path fails, and the change after it is skipped', 'exists'],
    ['a move under a file fails, and the change after it is skipped', 'not-a-directory'],
    ['a pipe change fails, and the change after it is skipped', 'unsupported'],
    ['a link from a missing path fails, and the change after it is skipped', 'not-found'],
    ['a link from a directory fails, and the change after it is skipped', 'is-a-directory'],
    ['a link onto an existing path fails, and the change after it is skipped', 'exists'],
  ])('a change the node adapter cannot perform is answered as failed with its reason: %s', (name, reason) => {
    expect(changed.filter(entry => entry.name === name)).toStrictEqual([
      { name, outcomes: [{ kind: 'failed', reason }, { kind: 'skipped' }], after: REAL_FOLDER },
    ])
  })

  it('a link change gives an existing file a second name with the same content', () => {
    expect(changed.filter(entry => entry.name === 'a link change gives a file a second name')).toStrictEqual([
      {
        name: 'a link change gives a file a second name',
        outcomes: [{ kind: 'applied' }],
        after: {
          entries: [
            { path: 'bin/run', kind: 'file', content: 'IyEvYmluL3NoCmVjaG8gcnVuCg==', executable: true, links: 1 },
            { path: 'empty', kind: 'directory' },
            { path: 'link', kind: 'symlink', target: 'src/a.ts' },
            { path: 'linked-dir', kind: 'symlink', target: 'src' },
            { path: 'names/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 2 },
            { path: 'src/a.spec.ts', kind: 'file', content: 'YSBzcGVjCg==', executable: false, links: 1 },
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 2 },
            { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
          ],
        },
      },
    ])
  })

  it('a write to one name of a linked file leaves the other name unchanged', () => {
    expect(changed.filter(entry => entry.name === 'a write to one name of a linked file leaves the other name unchanged')).toStrictEqual([
      {
        name: 'a write to one name of a linked file leaves the other name unchanged',
        outcomes: [{ kind: 'applied' }, { kind: 'applied' }],
        after: {
          entries: [
            { path: 'bin/run', kind: 'file', content: 'IyEvYmluL3NoCmVjaG8gcnVuCg==', executable: true, links: 1 },
            { path: 'empty', kind: 'directory' },
            { path: 'link', kind: 'symlink', target: 'src/a.ts' },
            { path: 'linked-dir', kind: 'symlink', target: 'src' },
            { path: 'names/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
            { path: 'src/a.spec.ts', kind: 'file', content: 'YSBzcGVjCg==', executable: false, links: 1 },
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSA0Cg==', executable: false, links: 1 },
            { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
          ],
        },
      },
    ])
  })
})

it("the node adapter's readLines yields each line written to a named pipe in order", () => {
  expect(generated.pipe.reading).toStrictEqual({
    written: [{ kind: 'written' }, { kind: 'written' }],
    lines: [
      { kind: 'line', text: 'first' },
      { kind: 'line', text: 'second' },
      { kind: 'line', text: 'third' },
    ],
    ended: true,
  })
})
