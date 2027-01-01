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
  cwd: '/work',
  tmpdir: '/tmp',
  pid: 1,
  argv: [],
  execArgv: [],
}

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

  it('is .cache in the home directory on linux when both variables are unset', () => {
    expect(userCacheBase({ ...FACTS, env: {} })).toBe('/home/ada/.cache')
  })

  it('is .cache in the home directory on linux when both variables are empty', () => {
    expect(userCacheBase({ ...FACTS, env: { XDG_CACHE_HOME: '', LOCALAPPDATA: '' } })).toBe('/home/ada/.cache')
  })

  it('is .cache in the home directory on darwin when neither variable is set', () => {
    expect(userCacheBase({ ...FACTS, os: 'darwin', home: '/Users/ada' })).toBe('/Users/ada/.cache')
  })

  it('is .cache in the home directory on win32, joined by a backslash, when neither variable is set', () => {
    expect(userCacheBase({ ...FACTS, os: 'win32', home: 'C:\\Users\\ada' })).toBe('C:\\Users\\ada\\.cache')
  })
})
