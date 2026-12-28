import type { HttpHeaders, HttpRequest } from '../types'

const sameHeaders = (a: HttpHeaders, b: HttpHeaders): boolean =>
  a.length === b.length &&
  a.every(([name, value], index) => {
    const other = b[index]
    return other?.[0] === name && other[1] === value
  })

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, index) => b[index] === byte)

export const sameRequest = (a: HttpRequest, b: HttpRequest): boolean =>
  a.method === b.method &&
  a.url === b.url &&
  sameBytes(a.body, b.body) &&
  a.timeLimitMs === b.timeLimitMs &&
  sameHeaders(a.headers, b.headers)
