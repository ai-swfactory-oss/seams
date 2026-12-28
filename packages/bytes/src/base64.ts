import { type Err, err, ok, type Result } from '@ai-swfactory-oss/fp'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

const PADDED_SHAPE = /^[A-Za-z0-9+/]*={0,2}$/

export interface InvalidBase64 {
  readonly kind: 'invalid-base64'
  readonly length: number
}

export const encodeBase64 = (bytes: Uint8Array): string => {
  let out = ''
  let buffer = 0
  let bits = 0
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xfff
    bits += 8
    while (bits >= 6) {
      bits -= 6
      out += ALPHABET.charAt((buffer >> bits) & 0x3f)
    }
  }
  const tail = bits > 0 ? ALPHABET.charAt((buffer << (6 - bits)) & 0x3f) : ''
  return out + tail + '=='.slice(0, (3 - (bytes.length % 3)) % 3)
}

const invalid = (text: string): Err<InvalidBase64> => err({ kind: 'invalid-base64', length: text.length })

const decodedSextets = (sextets: string): Uint8Array => {
  const bytes = new Uint8Array(sextets.length)
  let filled = 0
  let buffer = 0
  let bits = 0
  for (const char of sextets) {
    buffer = ((buffer << 6) | ALPHABET.indexOf(char)) & 0xfff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[filled] = (buffer >> bits) & 0xff
      filled += 1
    }
  }
  return bytes.slice(0, filled)
}

const lastGroupOf = (bytes: Uint8Array): Uint8Array => bytes.subarray(Math.floor((bytes.length - 1) / 3) * 3)

export const decodeBase64 = (text: string): Result<Uint8Array, InvalidBase64> => {
  if (text.length % 4 !== 0 || !PADDED_SHAPE.test(text)) return invalid(text)
  const decoded = decodedSextets(text.replace(/=/g, ''))
  return encodeBase64(lastGroupOf(decoded)) === text.slice(-4) ? ok(decoded) : invalid(text)
}
