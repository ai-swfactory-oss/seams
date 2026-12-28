import { describe, expect, it } from 'vitest'

import { formatRecord, lineStyleOf } from './line'

it('formatRecord quotes a field value that is empty or holds a space, a quote or an equals sign, and keeps a message on one line', () => {
  expect(
    formatRecord({ level: 'warn', message: 'two\nlines', fields: { empty: '', path: 'a b', said: 'x"y', pair: 'k=v' } }, { colour: false }),
  ).toEqual('WARN two\\nlines empty="" path="a b" said="x\\"y" pair="k=v"\n')
})

describe('lineStyleOf colours only when stderr is a TTY and NO_COLOR is not set', () => {
  it('gives no colour when no stream is a TTY', () => {
    expect(lineStyleOf({ env: {}, tty: { stdin: false, stdout: false, stderr: false, columns: undefined } })).toEqual({ colour: false })
  })

  it('gives colour when stderr is a TTY', () => {
    expect(lineStyleOf({ env: {}, tty: { stdin: true, stdout: true, stderr: true, columns: 80 } })).toEqual({ colour: true })
  })

  it('gives no colour when only stdin and stdout are a TTY', () => {
    expect(lineStyleOf({ env: {}, tty: { stdin: true, stdout: true, stderr: false, columns: 80 } })).toEqual({ colour: false })
  })

  it('gives no colour on a TTY when NO_COLOR is set', () => {
    expect(lineStyleOf({ env: { NO_COLOR: '1' }, tty: { stdin: true, stdout: true, stderr: true, columns: 80 } })).toEqual({
      colour: false,
    })
  })

  it('gives colour on a TTY when NO_COLOR is empty', () => {
    expect(lineStyleOf({ env: { NO_COLOR: '' }, tty: { stdin: true, stdout: true, stderr: true, columns: 80 } })).toEqual({ colour: true })
  })
})
