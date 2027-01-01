import { normalisePath } from '../paths'
import { map, type Result } from '../result'
import type { InvalidPath, Selection } from '../types'
import { createGlobMatcher } from './glob'
import { isWithin, relativeTo } from './within'

export interface SelectedRoot {
  readonly root: string
  readonly selects: (path: string) => boolean
}

export const selectionMatcher = (selection: Selection): Result<SelectedRoot, InvalidPath> => {
  const included = selection.include.map(createGlobMatcher)
  const excluded = selection.exclude.map(createGlobMatcher)
  return map(
    (root: string): SelectedRoot => ({
      root,
      selects: path => {
        if (path === root || !isWithin(path, root)) return false
        const relative = relativeTo(path, root)
        return (included.length === 0 || included.some(test => test(relative))) && !excluded.some(test => test(relative))
      },
    }),
  )(normalisePath(selection.root))
}
