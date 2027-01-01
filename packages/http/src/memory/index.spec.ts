import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { HttpRequest } from '../index'
import { createMemoryHttp, type MemoryHttp } from './index'

const LIMIT = 5_000

describe('memory http with two exchanges, after the first is used', () => {
  let used: MemoryHttp
  let second: HttpRequest

  beforeEach(async () => {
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
  })

  describe('after the second is used', () => {
    beforeEach(async () => {
      await used.send(second)
    })

    it('reports no leftover once every exchange is used', () => {
      expect(used.state()).toStrictEqual({ exchanges: [] })
    })
  })
})

describe('memory http whose next exchange is a failure', () => {
  let failing: MemoryHttp
  let request: HttpRequest

  beforeAll(() => {
    request = {
      method: 'GET',
      url: 'https://api.example/b',
      headers: [],
      body: new Uint8Array(),
      timeLimitMs: LIMIT,
    }
    failing = createMemoryHttp({
      exchanges: [{ request, outcome: { kind: 'failure', reason: 'reset', message: 'socket hang up' } }],
    })
  })

  it('a failure is answered as data', async () => {
    expect(await failing.send(request)).toEqual({ kind: 'failure', reason: 'reset', message: 'socket hang up' })
  })
})
