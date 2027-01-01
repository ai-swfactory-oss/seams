import { beforeAll, describe, expect, it } from 'vitest'

import { createGlobMatcher } from './glob'

describe('the matcher of a glob', () => {
  let star: (path: string) => boolean
  let questionMark: (path: string) => boolean
  let leading: (path: string) => boolean
  let trailing: (path: string) => boolean
  let inner: (path: string) => boolean
  let braces: (path: string) => boolean
  let regexCharacters: (path: string) => boolean
  let escaped: (path: string) => boolean
  let besideEscaped: (path: string) => boolean

  beforeAll(() => {
    star = createGlobMatcher('*.ts')
    questionMark = createGlobMatcher('a?c')
    leading = createGlobMatcher('**/*.ts')
    trailing = createGlobMatcher('src/**')
    inner = createGlobMatcher('a/**/b')
    braces = createGlobMatcher('*.{ts,{m,c}js}')
    regexCharacters = createGlobMatcher('[a]^b$.c+(d)|e')
    escaped = createGlobMatcher('dir\\*/sub\\{1\\,2\\}/x\\?.txt')
    besideEscaped = createGlobMatcher('\\{a\\,b\\}*.txt')
  })

  it.each([
    ['a.ts', true],
    ['.hidden.ts', true],
    ['dir/a.ts', false],
    ['a.tsx', false],
  ])('createGlobMatcher matches * within one segment, dotfiles included: %s', (path, expected) => {
    expect(star(path)).toBe(expected)
  })

  it.each([
    ['abc', true],
    ['a/c', false],
    ['ac', false],
  ])('createGlobMatcher matches ? as one character within one segment: %s', (path, expected) => {
    expect(questionMark(path)).toBe(expected)
  })

  it.each([
    ['a.ts', true],
    ['x/a.ts', true],
    ['x/y/a.ts', true],
  ])('createGlobMatcher matches a leading ** as zero or more whole segments: %s', (path, expected) => {
    expect(leading(path)).toBe(expected)
  })

  it.each([
    ['src', true],
    ['src/a', true],
    ['src/a/b', true],
    ['srcx', false],
  ])('createGlobMatcher matches a trailing ** as zero or more whole segments: %s', (path, expected) => {
    expect(trailing(path)).toBe(expected)
  })

  it.each([
    ['a/b', true],
    ['a/x/b', true],
    ['a/x/y/b', true],
    ['ab', false],
  ])('createGlobMatcher matches an inner ** as zero or more whole segments: %s', (path, expected) => {
    expect(inner(path)).toBe(expected)
  })

  it.each([
    ['a.ts', true],
    ['a.mjs', true],
    ['a.cjs', true],
    ['a.js', false],
  ])('createGlobMatcher matches either alternative of a brace group, nested ones too: %s', (path, expected) => {
    expect(braces(path)).toBe(expected)
  })

  it.each([
    ['[a]^b$.c+(d)|e', true],
    ['a^b$.c+(d)|e', false],
    ['[a]^b$xc+(d)|e', false],
    ['[a]^b$.cc(d)|e', false],
    ['[a]^b$.c+d|e', false],
    ['[a]^b$.c+(d)', false],
  ])('a glob with regex characters matches them literally: %s', (path, expected) => {
    expect(regexCharacters(path)).toBe(expected)
  })

  it.each([
    ['dir*/sub{1,2}/x?.txt', true],
    ['dirA/sub1/xA.txt', false],
    ['dir*/sub1/x?.txt', false],
  ])('a glob whose characters are all escaped matches only that path: %s', (path, expected) => {
    expect(escaped(path)).toBe(expected)
  })

  it.each([
    ['{a,b}.txt', true],
    ['{a,b}-1.txt', true],
    ['a.txt', false],
  ])('an unescaped glob character still works beside an escaped one: %s', (path, expected) => {
    expect(besideEscaped(path)).toBe(expected)
  })
})
