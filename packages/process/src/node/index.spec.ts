import { describe, expect, it } from 'vitest'

import generated from '../../tests/generated/node-results.json'

describe('the node adapter on the three location forms', () => {
  it("under a pnpm isolated install the node adapter runs the selected target package's executable resolved from the anchor with an empty PATH", () => {
    expect(generated.cases.filter(entry => entry.name === 'native-target-under-pnpm')).toStrictEqual([
      {
        name: 'native-target-under-pnpm',
        execution: { kind: 'exited', exitCode: 0, stdout: 'ZGFyd2luLWFybTY0IFBBVEg9W10=', stderr: '', changes: [] },
      },
    ])
  })

  it("the location's env variables reach the started process as paths inside the resolved tree", () => {
    expect(generated.cases.filter(entry => entry.name === 'native-target-location-env')).toStrictEqual([
      {
        name: 'native-target-location-env',
        execution: { kind: 'exited', exitCode: 0, stdout: 'dG9vbCBkYXRh', stderr: '', changes: [] },
      },
    ])
  })

  it("a variable set in both the location's env and the invocation's env reaches the started process with the location's value", () => {
    expect(generated.cases.filter(entry => entry.name === 'native-target-env-in-both')).toStrictEqual([
      {
        name: 'native-target-env-in-both',
        execution: { kind: 'exited', exitCode: 0, stdout: 'dG9vbCBkYXRh', stderr: '', changes: [] },
      },
    ])
  })

  it("a module location starts the adapter's own node with the resolved entry", () => {
    expect(generated.cases.filter(entry => entry.name === 'module-entry')).toStrictEqual([
      {
        name: 'module-entry',
        execution: { kind: 'exited', exitCode: 0, stdout: 'PG5vZGU+IC0tdmVyc2lvbg==', stderr: '', changes: [] },
      },
    ])
  })

  it('a host matching no table entry gives a not-started outcome naming the target and execute does not throw', () => {
    expect(generated.cases.filter(entry => entry.name === 'native-target-without-entry')).toStrictEqual([
      {
        name: 'native-target-without-entry',
        execution: { kind: 'not-started', reason: 'unsupported-host', message: 'the location has no entry for the target darwin-x64' },
      },
    ])
  })

  it('a selected package that is not installed gives a not-started outcome naming the target and execute does not throw', () => {
    expect(generated.cases.filter(entry => entry.name === 'refuses-native-targets-location')).toStrictEqual([
      {
        name: 'refuses-native-targets-location',
        execution: {
          kind: 'not-started',
          reason: 'not-found',
          message:
            'the target darwin-arm64 did not start: the package @ai-swfactory-oss/yamllint-darwin-arm64 is not installed, or has no file bin/yamllint',
        },
      },
    ])
  })

  it('a path outside root is refused as data naming the location', () => {
    expect(generated.cases.filter(entry => entry.name === 'refuses-location-outside-root')).toStrictEqual([
      {
        name: 'refuses-location-outside-root',
        execution: { kind: 'not-started', reason: 'other', message: 'the location ../outside.sh is outside the root <root>' },
      },
    ])
  })

  it('a location that is neither a native target table nor a module entry is refused as data naming the location', () => {
    expect(generated.cases.filter(entry => entry.name === 'refuses-module-entry-location')).toStrictEqual([
      {
        name: 'refuses-module-entry-location',
        execution: {
          kind: 'not-started',
          reason: 'other',
          message: 'the location {"anchor":"file:///x/index.js","module":"bin"} is neither a native target table nor a module entry',
        },
      },
    ])
  })
})
