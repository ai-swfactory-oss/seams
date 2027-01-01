import { assert, beforeAll, describe, expect, it } from 'vitest'

import { decodeBase64, encodeBase64 } from './base64'

interface Inputs {
  readonly nothing: Uint8Array
  readonly f: Uint8Array
  readonly fo: Uint8Array
  readonly foo: Uint8Array
  readonly foob: Uint8Array
  readonly highBits: Uint8Array
}

const ENCODED: readonly (readonly [keyof Inputs, string])[] = [
  ['nothing', ''],
  ['f', 'Zg=='],
  ['fo', 'Zm8='],
  ['foo', 'Zm9v'],
  ['foob', 'Zm9vYg=='],
  ['highBits', '+/8='],
]

describe('encodeBase64 at every length that pads differently', () => {
  let inputs: Inputs

  beforeAll(() => {
    const encoder = new TextEncoder()
    inputs = {
      nothing: new Uint8Array(),
      f: encoder.encode('f'),
      fo: encoder.encode('fo'),
      foo: encoder.encode('foo'),
      foob: encoder.encode('foob'),
      highBits: Uint8Array.of(0xfb, 0xff),
    }
  })

  it.each(ENCODED)('encodes the standard alphabet with padding: %s', (name, encoded) => {
    expect(encodeBase64(inputs[name])).toBe(encoded)
  })
})

describe('decodeBase64 answers text that is not padded base64 with the whole invalid-base64 err and its length', () => {
  it('refuses a length that is not a multiple of four', () => {
    expect(decodeBase64('Zm9')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 3 } })
  })

  it('refuses a character outside the alphabet', () => {
    expect(decodeBase64('Zm9-')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 4 } })
  })

  it('refuses the url-safe alphabet', () => {
    expect(decodeBase64('-_8=')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 4 } })
  })

  it('refuses padding before the end', () => {
    expect(decodeBase64('Zg==Zm8=')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 8 } })
  })

  it('refuses three padding characters', () => {
    expect(decodeBase64('Z===')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 4 } })
  })

  it('refuses whitespace', () => {
    expect(decodeBase64('Zm9v\n')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 5 } })
  })

  it('refuses bits that a canonical encoding leaves zero', () => {
    expect(decodeBase64('Zh==')).toStrictEqual({ ok: false, error: { kind: 'invalid-base64', length: 4 } })
  })
})

const EVERY_BYTE_TEXT =
  'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0+P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1hZ' +
  'WltcXV5fYGFiY2RlZmdoaWprbG1ub3BxcnN0dXZ3eHl6e3x9fn+AgYKDhIWGh4iJiouMjY6PkJGSk5SVlpeYmZqbnJ2en6ChoqOkpaanqKmqq6ytrq+wsbKz' +
  'tLW2t7i5uru8vb6/wMHCw8TFxsfIycrLzM3Oz9DR0tPU1dbX2Nna29zd3t/g4eLj5OXm5+jp6uvs7e7v8PHy8/T19vf4+fr7/P3+/w=='

describe('the 256 byte values', () => {
  let everyByte: Uint8Array
  let decoded: Uint8Array

  beforeAll(() => {
    everyByte = Uint8Array.from({ length: 256 }, (_, index) => index)
    const result = decodeBase64(EVERY_BYTE_TEXT)
    assert(result.ok, 'the text of every byte is refused')
    decoded = result.value
  })

  it('the 256 byte values encode to this exact base64 text', () => {
    expect(encodeBase64(everyByte)).toBe(EVERY_BYTE_TEXT)
  })

  it('round-trips every byte value', () => {
    expect(encodeBase64(decoded)).toBe(EVERY_BYTE_TEXT)
  })
})
