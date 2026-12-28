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

describe('what the child of an in-place run gets', () => {
  it('an in-place run gets exactly the environment of its invocation', () => {
    expect(generated.cases.filter(entry => entry.name === 'environment')).toStrictEqual([
      {
        name: 'environment',
        execution: { kind: 'exited', exitCode: 0, stdout: 'R1JFRVRJTkc9aGVsbG8K', stderr: '', changes: [] },
      },
    ])
  })

  it('an in-place run gets the working directory and stdin of its invocation', () => {
    expect(generated.cases.filter(entry => entry.name === 'where-and-stdin')).toStrictEqual([
      {
        name: 'where-and-stdin',
        execution: { kind: 'exited', exitCode: 0, stdout: 'PHJvb3Q+L3N1Ygppbgo=', stderr: '', changes: [] },
      },
    ])
  })
})

describe('the node adapter that looks for no changes', () => {
  it('an uncaptured run returns its ending and output and looks for no changes', () => {
    expect(generated.cases.filter(entry => entry.name === 'uncaptured-run')).toStrictEqual([
      {
        name: 'uncaptured-run',
        execution: { kind: 'exited', exitCode: 3, stdout: 'b3V0', stderr: 'ZXJy', changes: [] },
        paths: [{ path: 'out.txt' }, { path: 'run.sh' }],
      },
    ])
  })

  it('an uncaptured run needs no overlay on a linux host', () => {
    expect(generated.cases.filter(entry => entry.name === 'uncaptured-on-linux')).toStrictEqual([
      {
        name: 'uncaptured-on-linux',
        execution: { kind: 'exited', exitCode: 0, stdout: 'TGludXgK', stderr: '', changes: [] },
      },
    ])
  })

  it('an uncaptured run ends timed-out at its time limit and the processes it started are ended with it', () => {
    expect(generated.cases.filter(entry => entry.name === 'uncaptured-time-limit')).toStrictEqual([
      {
        name: 'uncaptured-time-limit',
        execution: { kind: 'timed-out', stdout: '', stderr: '', changes: [] },
        paths: [{ path: 'run.sh' }],
      },
    ])
  })

  it('an uncaptured run starts the program a native target table names for a linux host', () => {
    expect(generated.cases.filter(entry => entry.name === 'uncaptured-native-target-on-linux')).toStrictEqual([
      {
        name: 'uncaptured-native-target-on-linux',
        execution: { kind: 'exited', exitCode: 0, stdout: 'TGludXgK', stderr: '', changes: [] },
      },
    ])
  })
})
