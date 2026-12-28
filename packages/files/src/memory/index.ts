import { APPLIED, applyInOrder } from '../domain/apply'
import { NO_LINES, pipeReaders } from '../domain/pipe-readers'
import { snapshotOf, stepOf, treeOfVolume, type Volume, volumeOf } from '../domain/volume'
import { treeFromJson, treeToJson } from '../json'
import { normalisePath } from '../paths'
import type { Files, Tree, TreeJson, TreeRefusal } from '../types'

export interface MemoryFiles extends Files {
  readonly state: () => TreeJson
}

export type CreatedMemoryFiles = { readonly kind: 'files'; readonly files: MemoryFiles } | TreeRefusal

type PipeAt = { readonly kind: 'pipe'; readonly path: string } | { readonly kind: 'not-a-pipe' }

const NOT_A_PIPE: PipeAt = { kind: 'not-a-pipe' }

const memoryFilesOf = (initial: Tree): MemoryFiles => {
  let volume: Volume = volumeOf(initial)
  const readers = pipeReaders()
  const pipeAt = (path: string): PipeAt => {
    const normalised = normalisePath(path)
    if (!normalised.ok) return NOT_A_PIPE
    const entry = volume.get(normalised.value)
    return entry?.kind === 'pipe' ? { kind: 'pipe', path: normalised.value } : NOT_A_PIPE
  }
  return {
    readLines: (path, { signal }) => {
      const pipe = pipeAt(path)
      return pipe.kind === 'pipe' ? readers.open(pipe.path, signal) : NO_LINES
    },
    writeLine: (path, line) => {
      const pipe = pipeAt(path)
      if (pipe.kind === 'not-a-pipe') return Promise.resolve({ kind: 'failed', reason: 'not-a-pipe' })
      const first = readers.first(pipe.path)
      if (first.kind === 'none') return Promise.resolve({ kind: 'no-reader' })
      for (const part of line.split('\n')) first.reader.deliver(part)
      return Promise.resolve({ kind: 'written' })
    },
    snapshot: selection => Promise.resolve(snapshotOf(volume, selection)),
    apply: changes =>
      applyInOrder(changes, change => {
        const step = stepOf(volume, change)
        if (step.kind === 'failed') return Promise.resolve({ kind: 'failed', reason: step.failure })
        volume = step.volume
        return Promise.resolve(APPLIED)
      }),
    state: () => treeToJson(treeOfVolume(volume)),
  }
}

export const createMemoryFiles = (initial: TreeJson): CreatedMemoryFiles => {
  const checked = treeFromJson(initial)
  return checked.ok ? { kind: 'files', files: memoryFilesOf(checked.value) } : checked.error
}
