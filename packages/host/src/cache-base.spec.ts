import { describe, expect, it } from 'vitest'

import { userCacheBase } from './cache-base'
import type { HostFacts } from './facts'

const FACTS: HostFacts = {
  env: {},
  os: 'linux',
  arch: 'x64',
  home: '/home/ada',
  tty: { stdin: false, stdout: false, stderr: false, columns: undefined },
  timeZone: 'UTC',
  locale: 'en-US',
}

const NEITHER_SET: readonly (readonly [string, HostFacts, string])[] = [
  ['linux, both unset', { ...FACTS, env: {} }, '/home/ada/.cache'],
  ['linux, both empty', { ...FACTS, env: { XDG_CACHE_HOME: '', LOCALAPPDATA: '' } }, '/home/ada/.cache'],
  ['darwin', { ...FACTS, os: 'darwin', home: '/Users/ada' }, '/Users/ada/.cache'],
  ['win32', { ...FACTS, os: 'win32', home: 'C:\\Users\\ada' }, 'C:\\Users\\ada\\.cache'],
]

describe('userCacheBase', () => {
  it('is XDG_CACHE_HOME when it is set, before LOCALAPPDATA', () => {
    expect(userCacheBase({ ...FACTS, env: { XDG_CACHE_HOME: '/var/cache/ada', LOCALAPPDATA: '/local' } })).toBe('/var/cache/ada')
  })

  it('falls through an empty XDG_CACHE_HOME to LOCALAPPDATA, as if it were unset', () => {
    expect(userCacheBase({ ...FACTS, env: { XDG_CACHE_HOME: '', LOCALAPPDATA: '/local' } })).toBe('/local')
  })

  it('is LOCALAPPDATA when XDG_CACHE_HOME is not set', () => {
    expect(userCacheBase({ ...FACTS, os: 'win32', home: 'C:\\Users\\ada', env: { LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local' } })).toBe(
      'C:\\Users\\ada\\AppData\\Local',
    )
  })

  it.each(NEITHER_SET)('is .cache in the home directory when neither is set, on every OS: %s', (_, facts, base) => {
    expect(userCacheBase(facts)).toBe(base)
  })
})
