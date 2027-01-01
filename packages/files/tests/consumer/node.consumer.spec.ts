import type { ChangeJson, Files, Selection, TreeJson } from '@ai-swfactory-oss/files'
import { generateFilesResults } from '@ai-swfactory-oss/files/generate'
import { createNodeFiles } from '@ai-swfactory-oss/files/node'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SETUP: TreeJson = {
  entries: [
    { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
    { path: 'src/a.spec.ts', kind: 'file', content: 'YSBzcGVjCg==', executable: false, links: 1 },
    { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
    { path: 'bin/run', kind: 'file', content: 'IyEvYmluL3NoCmVjaG8gcnVuCg==', executable: true, links: 1 },
    { path: 'link', kind: 'symlink', target: 'src/a.ts' },
    { path: 'linked-dir', kind: 'symlink', target: 'src' },
    { path: 'empty', kind: 'directory' },
  ],
}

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

const UNCHANGED = { setup: SETUP, snapshot: REAL_FOLDER, after: REAL_FOLDER }

const EVERYTHING: Selection = { root: '', include: [], exclude: [] }

const NEXT: ChangeJson = { kind: 'write', path: 'after.txt', content: 'YWZ0ZXIK', executable: false }

describe('the node adapter in a real folder', () => {
  let files: Files

  beforeEach(async () => {
    await createNodeFiles({ root: '.' }).apply([{ kind: 'mkdir', path: 'files-node-root' }])
    files = createNodeFiles({ root: 'files-node-root' })
  })

  afterEach(async () => {
    await createNodeFiles({ root: '.' }).apply([{ kind: 'delete', path: 'files-node-root' }])
  })

  it("the node adapter's snapshot of a real folder returns the selected files, symlinks and directories with their content and executable bit", async () => {
    expect(await generateFilesResults({ setup: SETUP, selection: EVERYTHING, changes: [] }, { files })).toStrictEqual({
      kind: 'results',
      results: { ...UNCHANGED, outcomes: [] },
    })
  })

  it("the node adapter's snapshot under a root returns only the entries that its include and exclude patterns select", async () => {
    expect(
      await generateFilesResults(
        { setup: SETUP, selection: { root: 'src', include: ['**/*.ts'], exclude: ['*.spec.ts'] }, changes: [] },
        { files },
      ),
    ).toStrictEqual({
      kind: 'results',
      results: {
        setup: SETUP,
        snapshot: {
          entries: [
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
            { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
          ],
        },
        outcomes: [],
        after: {
          entries: [
            { path: 'src/a.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGEgPSAxCg==', executable: false, links: 1 },
            { path: 'src/deep/b.ts', kind: 'file', content: 'ZXhwb3J0IGNvbnN0IGIgPSAyCg==', executable: false, links: 1 },
          ],
        },
      },
    })
  })

  it("the node adapter's snapshot of a root that is a symlink to a directory returns no entry", async () => {
    expect(
      await generateFilesResults({ setup: SETUP, selection: { root: 'linked-dir', include: [], exclude: [] }, changes: [] }, { files }),
    ).toStrictEqual({
      kind: 'results',
      results: { setup: SETUP, snapshot: { entries: [] }, outcomes: [], after: { entries: [] } },
    })
  })

  it("the node adapter's apply performs each kind of change on the disk and answers each change's outcome", async () => {
    expect(
      await generateFilesResults(
        {
          setup: SETUP,
          selection: EVERYTHING,
          changes: [
            { kind: 'write', path: 'new/nested/c.ts', content: 'Ywo=', executable: false },
            { kind: 'write', path: 'src/a.ts', content: 'ZXhwb3J0IGNvbnN0IGEgPSAzCg==', executable: false },
            { kind: 'write', path: 'bin/tool', content: 'IyEvYmluL3NoCg==', executable: true },
            { kind: 'write', path: 'bin/run', content: 'bm8gbG9uZ2VyIGV4ZWN1dGFibGUK', executable: false },
            { kind: 'write', path: 'link', content: 'YSBmaWxlIHdoZXJlIHRoZSBzeW1saW5rIHdhcwo=', executable: false },
            { kind: 'symlink', path: 'links/to-b', target: '../src/deep/b.ts' },
            { kind: 'mkdir', path: 'made/here' },
            { kind: 'mkdir', path: 'src' },
            { kind: 'delete', path: 'src/a.spec.ts' },
            { kind: 'delete', path: 'empty' },
            { kind: 'move', from: 'src/deep', to: 'lib/moved' },
            { kind: 'move', from: 'new/nested/c.ts', to: 'c.ts' },
            { kind: 'delete', path: 'linked-dir' },
          ],
        },
        { files },
      ),
    ).toStrictEqual({
      kind: 'results',
      results: {
        setup: SETUP,
        snapshot: REAL_FOLDER,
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
    })
  })

  describe('a change the node adapter cannot perform is answered as failed with its reason', () => {
    it('an absolute path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          {
            setup: SETUP,
            selection: EVERYTHING,
            changes: [{ kind: 'write', path: '/abs', content: 'eA==', executable: false }, NEXT],
          },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'invalid-path' }, { kind: 'skipped' }] },
      })
    })

    it('a path that leaves the root fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          {
            setup: SETUP,
            selection: EVERYTHING,
            changes: [{ kind: 'write', path: '../out', content: 'eA==', executable: false }, NEXT],
          },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'invalid-path' }, { kind: 'skipped' }] },
      })
    })

    it('the root itself fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults({ setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'delete', path: '' }, NEXT] }, { files }),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'invalid-path' }, { kind: 'skipped' }] },
      })
    })

    it('a delete of a missing path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'delete', path: 'missing' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-found' }, { kind: 'skipped' }] },
      })
    })

    it('a symlink over an existing file fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'symlink', path: 'src/a.ts', target: 'x' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'exists' }, { kind: 'skipped' }] },
      })
    })

    it('a mkdir over an existing file fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults({ setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'mkdir', path: 'bin/run' }, NEXT] }, { files }),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'exists' }, { kind: 'skipped' }] },
      })
    })

    it('a write over a directory fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          {
            setup: SETUP,
            selection: EVERYTHING,
            changes: [{ kind: 'write', path: 'src', content: 'eA==', executable: false }, NEXT],
          },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'is-a-directory' }, { kind: 'skipped' }] },
      })
    })

    it('a write under a file fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          {
            setup: SETUP,
            selection: EVERYTHING,
            changes: [{ kind: 'write', path: 'src/a.ts/x', content: 'eA==', executable: false }, NEXT],
          },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-a-directory' }, { kind: 'skipped' }] },
      })
    })

    it('a write under a symlink to a directory fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          {
            setup: SETUP,
            selection: EVERYTHING,
            changes: [{ kind: 'write', path: 'linked-dir/x.ts', content: 'eA==', executable: false }, NEXT],
          },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-a-directory' }, { kind: 'skipped' }] },
      })
    })

    it('a move into itself fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'move', from: 'src', to: 'src/inner' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'invalid-path' }, { kind: 'skipped' }] },
      })
    })

    it('a move of a missing path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'move', from: 'missing', to: 'there' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-found' }, { kind: 'skipped' }] },
      })
    })

    it('a move onto an existing path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'move', from: 'src/a.ts', to: 'bin/run' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'exists' }, { kind: 'skipped' }] },
      })
    })

    it('a move under a file fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'move', from: 'src/a.ts', to: 'bin/run/a.ts' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-a-directory' }, { kind: 'skipped' }] },
      })
    })

    it('a pipe change fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults({ setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'pipe', path: 'events' }, NEXT] }, { files }),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'unsupported' }, { kind: 'skipped' }] },
      })
    })

    it('a link from a missing path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'link', from: 'missing', to: 'there' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'not-found' }, { kind: 'skipped' }] },
      })
    })

    it('a link from a directory fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'link', from: 'src/deep', to: 'there' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'is-a-directory' }, { kind: 'skipped' }] },
      })
    })

    it('a link onto an existing path fails, and the change after it is skipped', async () => {
      expect(
        await generateFilesResults(
          { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'link', from: 'src/a.ts', to: 'bin/run' }, NEXT] },
          { files },
        ),
      ).toStrictEqual({
        kind: 'results',
        results: { ...UNCHANGED, outcomes: [{ kind: 'failed', reason: 'exists' }, { kind: 'skipped' }] },
      })
    })
  })

  it('a link change gives an existing file a second name with the same content', async () => {
    expect(
      await generateFilesResults(
        { setup: SETUP, selection: EVERYTHING, changes: [{ kind: 'link', from: 'src/a.ts', to: 'names/a.ts' }] },
        { files },
      ),
    ).toStrictEqual({
      kind: 'results',
      results: {
        setup: SETUP,
        snapshot: REAL_FOLDER,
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
    })
  })

  it('a write to one name of a linked file leaves the other name unchanged', async () => {
    expect(
      await generateFilesResults(
        {
          setup: SETUP,
          selection: EVERYTHING,
          changes: [
            { kind: 'link', from: 'src/a.ts', to: 'names/a.ts' },
            { kind: 'write', path: 'src/a.ts', content: 'ZXhwb3J0IGNvbnN0IGEgPSA0Cg==', executable: false },
          ],
        },
        { files },
      ),
    ).toStrictEqual({
      kind: 'results',
      results: {
        setup: SETUP,
        snapshot: REAL_FOLDER,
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
    })
  })
})
