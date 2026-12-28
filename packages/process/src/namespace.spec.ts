import { describe, expect, it } from 'vitest'

import { launchRefusal } from './namespace'

describe('a denied user namespace', () => {
  it('refuses with a clear error when the uid_map write is denied', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: write failed /proc/self/uid_map: Operation not permitted\n' })).toStrictEqual({
      kind: 'user-namespaces-unavailable',
      detail: 'unshare: write failed /proc/self/uid_map: Operation not permitted',
    })
  })

  it('refuses the same way when the gid_map or setgroups write is denied', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: write failed /proc/self/gid_map: Operation not permitted\n' })).toStrictEqual({
      kind: 'user-namespaces-unavailable',
      detail: 'unshare: write failed /proc/self/gid_map: Operation not permitted',
    })
  })

  it('refuses the same way when setgroups cannot be opened', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: cannot open /proc/self/setgroups: Permission denied\n' })).toStrictEqual({
      kind: 'user-namespaces-unavailable',
      detail: 'unshare: cannot open /proc/self/setgroups: Permission denied',
    })
  })

  it('refuses the same way when the kernel denies creating the user namespace at all', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: unshare failed: Operation not permitted\n' })).toStrictEqual({
      kind: 'user-namespaces-unavailable',
      detail: 'unshare: unshare failed: Operation not permitted',
    })
  })

  it('refuses the same way when the kernel has no space left for a user namespace', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: unshare failed: No space left on device\n' })).toStrictEqual({
      kind: 'user-namespaces-unavailable',
      detail: 'unshare: unshare failed: No space left on device',
    })
  })

  it('does not take any other launch failure for a denied user namespace', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'unshare: failed to execute /opt/bin/tool: No such file or directory\n' })).toStrictEqual({
      kind: 'granted',
    })
  })

  it('takes a launch that exits 0 as granted', () => {
    expect(launchRefusal({ exitCode: 0, stderr: '' })).toStrictEqual({ kind: 'granted' })
  })

  it('takes a uid_map message that another program wrote as granted', () => {
    expect(launchRefusal({ exitCode: 1, stderr: 'tool: write failed /proc/self/uid_map: Operation not permitted\n' })).toStrictEqual({
      kind: 'granted',
    })
  })

  it('takes a usage message of the started program as granted', () => {
    expect(launchRefusal({ exitCode: 2, stderr: 'usage: tool [file]\n' })).toStrictEqual({ kind: 'granted' })
  })
})
