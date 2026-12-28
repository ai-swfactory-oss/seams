import { beforeAll, describe, expect, it } from 'vitest'

import { parseHttpState } from '../generate/index'
import type { HttpRequest } from '../index'
import { createMemoryHttp, type MemoryHttp } from './index'

const LIMIT = 5_000

describe('memory http whose exchanges are used in order', () => {
  let used: MemoryHttp
  let failing: MemoryHttp
  let second: HttpRequest

  beforeAll(async () => {
    const first: HttpRequest = {
      method: 'GET',
      url: 'https://api.example/a',
      headers: [],
      body: new Uint8Array(),
      timeLimitMs: LIMIT,
    }
    second = { ...first, url: 'https://api.example/b' }
    used = createMemoryHttp({
      exchanges: [
        { request: first, outcome: { kind: 'response', status: 200, headers: [], body: new Uint8Array() } },
        { request: second, outcome: { kind: 'failure', reason: 'reset', message: 'socket hang up' } },
      ],
    })
    await used.send(first)
    await used.send(second)
    failing = createMemoryHttp({
      exchanges: [{ request: second, outcome: { kind: 'failure', reason: 'reset', message: 'socket hang up' } }],
    })
  })

  it('reports no leftover once every exchange is used', () => {
    expect(used.state()).toEqual({ exchanges: [] })
  })

  it('a failure is answered as data', async () => {
    expect(await failing.send(second)).toEqual({ kind: 'failure', reason: 'reset', message: 'socket hang up' })
  })
})

it.each([
  ['no body', { method: 'GET', url: 'https://api.example/a', headers: [], timeLimitMs: LIMIT }, 'body'],
  ['no time limit', { method: 'GET', url: 'https://api.example/a', headers: [], body: '' }, 'time-limit'],
])('refuses as data a generated exchange whose request lacks its body or its time limit: %s', (_, request, field) => {
  expect(parseHttpState({ exchanges: [{ request, outcome: { kind: 'response', status: 200, headers: [], body: '' } }] })).toEqual({
    ok: false,
    error: { kind: 'invalid-http-state', field },
  })
})
