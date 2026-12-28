import type { Tree } from '@ai-swfactory-oss/files'
import { beforeAll, describe, expect, it } from 'vitest'

import { applyBackPlan, changesFromUpper, type UpperEntry } from './overlay'

describe('the apply-back plan', () => {
  let lower: Tree
  let upper: readonly UpperEntry[]

  beforeAll(() => {
    lower = {
      entries: [
        { path: 'package.json', kind: 'file', content: new TextEncoder().encode('{}\n'), executable: false, links: 1 },
        { path: 'node_modules/.modules.yaml', kind: 'file', content: new TextEncoder().encode('a: 1\n'), executable: false, links: 1 },
      ],
    }
    upper = [
      { path: 'node_modules', kind: 'directory', opaque: true },
      { path: 'node_modules/b.js', kind: 'file', content: new TextEncoder().encode('b'), executable: false },
    ]
  })

  it('moves an opaque directory after deleting what it hides', () => {
    expect(applyBackPlan(upper, lower)).toEqual([
      { kind: 'delete', path: 'node_modules' },
      { kind: 'move-from-upper', path: 'node_modules' },
    ])
  })
})

describe('the upper layer becomes the change list', () => {
  let lower: Tree
  let upper: readonly UpperEntry[]

  beforeAll(() => {
    lower = {
      entries: [
        { path: 'README.md', kind: 'file', content: new TextEncoder().encode('hello\n'), executable: false, links: 1 },
        { path: 'bin/run', kind: 'file', content: new TextEncoder().encode('#!/bin/sh\n'), executable: true, links: 1 },
        { path: 'cache/a', kind: 'file', content: new TextEncoder().encode('a'), executable: false, links: 1 },
        { path: 'cache/b', kind: 'file', content: new TextEncoder().encode('b'), executable: false, links: 1 },
        { path: 'current', kind: 'symlink', target: 'v1' },
        { path: 'old.txt', kind: 'file', content: new TextEncoder().encode('old'), executable: false, links: 1 },
      ],
    }
    upper = [{ path: 'bin/run', kind: 'file', content: new TextEncoder().encode('#!/bin/sh\n'), executable: false }]
  })

  it('a mode-only change is listed as a stat-only change carrying no content', () => {
    expect(changesFromUpper(upper, lower)).toStrictEqual([{ kind: 'stat', path: 'bin/run', executable: false }])
  })

  it('lists nothing for an empty upper layer', () => {
    expect(changesFromUpper([], lower)).toEqual([])
  })
})
