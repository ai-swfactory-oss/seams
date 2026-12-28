import { assert, beforeEach, describe, expect, it } from 'vitest'

import { createMemoryFiles, type MemoryFiles } from '../memory/index'
import { type FilesGeneration, generateFilesResults } from './results'

const GENERATION: FilesGeneration = {
  setup: {
    entries: [
      { path: 'a', kind: 'directory' },
      { path: 'a/b', kind: 'symlink', target: '../c' },
    ],
  },
  selection: { root: '', include: [], exclude: [] },
  changes: [],
}

describe('the files generator on a setup holding a non-empty directory', () => {
  let files: MemoryFiles

  beforeEach(() => {
    const created = createMemoryFiles({ entries: [] })
    assert(created.kind === 'files', 'the initial tree is refused')
    files = created.files
  })

  it('the files generator refuses a setup holding a non-empty directory, returning a refusal as data naming the path', async () => {
    expect(await generateFilesResults(GENERATION, { files })).toEqual({ kind: 'non-empty-directory', path: 'a' })
  })

  describe('after the refusal', () => {
    beforeEach(async () => {
      await generateFilesResults(GENERATION, { files })
    })

    it('the files generator applies nothing for a setup holding a non-empty directory', () => {
      expect(files.state()).toEqual({ entries: [] })
    })
  })
})
