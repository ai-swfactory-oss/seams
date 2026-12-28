import { describe, expect, it } from 'vitest'

import generated from '../../tests/generated/own-exit-codes.json'

describe('the node own process', () => {
  it('the node own process sets process.exitCode to the given code and the spec restores the previous value', () => {
    expect(generated.cases.filter(entry => entry.name === 'sets-and-restores')).toStrictEqual([
      { name: 'sets-and-restores', stdout: 'set: 7\nrestored: true\n', exitCode: 0, signal: null },
    ])
  })

  it('the node own process called twice leaves process.exitCode at the last code', () => {
    expect(generated.cases.filter(entry => entry.name === 'last-code-wins')).toStrictEqual([
      { name: 'last-code-wins', stdout: 'set: 3\n', exitCode: 3, signal: null },
    ])
  })

  it('the node own process calls neither process.exit, process.kill nor process.abort', () => {
    expect(generated.cases.filter(entry => entry.name === 'ends-nothing')).toStrictEqual([
      { name: 'ends-nothing', stdout: 'later work ran\n', exitCode: 2, signal: null },
    ])
  })
})
