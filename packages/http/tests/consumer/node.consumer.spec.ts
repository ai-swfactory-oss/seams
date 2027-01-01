import { createServer, type Server } from 'node:http'

import type { Http } from '@ai-swfactory-oss/http'
import { createNodeHttp } from '@ai-swfactory-oss/http/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const PLATFORM_ADDED_HEADERS: readonly string[] = [
  'accept',
  'accept-encoding',
  'accept-language',
  'connection',
  'content-length',
  'host',
  'sec-fetch-mode',
  'user-agent',
]

describe('the node http adapter against a real server', () => {
  let http: Http
  let server: Server
  let nothing: Uint8Array
  let content: Uint8Array

  beforeAll(async () => {
    http = createNodeHttp()
    nothing = new Uint8Array()
    content = new TextEncoder().encode('{"a":1}')
    server = createServer((request, response) => {
      response.sendDate = false
      response.setHeader('connection', 'close')
      if (request.url === '/items?q=1') {
        response.setHeader('x-method', String(request.method))
        response.setHeader(
          'x-headers',
          Object.entries(request.headers)
            .filter(([name]) => !PLATFORM_ADDED_HEADERS.includes(name))
            .map(header => header.join('='))
            .join(' '),
        )
        request.pipe(response)
      }
      if (request.url === '/answer') {
        response.writeHead(201, { 'content-length': '5', 'content-type': 'text/plain', 'x-answer': '42' })
        response.end('hello')
      }
      if (request.url === '/from') {
        response.writeHead(302, { 'content-length': '0', location: '/elsewhere' })
        response.end()
      }
      if (request.url === '/elsewhere') {
        response.end('followed')
      }
    })
    await new Promise<void>(resolve => {
      server.listen(61998, '127.0.0.1', resolve)
    })
  })

  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })

  it('the node adapter sends a request with exactly its method, url, headers and body', async () => {
    expect(
      await http.send({
        method: 'POST',
        url: 'http://127.0.0.1:61998/items?q=1',
        headers: [
          ['content-type', 'application/json'],
          ['x-trace', 'abc'],
        ],
        body: content,
        timeLimitMs: 5_000,
      }),
    ).toStrictEqual({
      kind: 'response',
      status: 200,
      headers: [
        ['connection', 'close'],
        ['transfer-encoding', 'chunked'],
        ['x-headers', 'content-type=application/json x-trace=abc'],
        ['x-method', 'POST'],
      ],
      body: new Uint8Array([123, 34, 97, 34, 58, 49, 125]),
    })
  })

  it("the node adapter answers the response's status, headers and body", async () => {
    expect(
      await http.send({ method: 'GET', url: 'http://127.0.0.1:61998/answer', headers: [], body: nothing, timeLimitMs: 5_000 }),
    ).toStrictEqual({
      kind: 'response',
      status: 201,
      headers: [
        ['connection', 'close'],
        ['content-length', '5'],
        ['content-type', 'text/plain'],
        ['x-answer', '42'],
      ],
      body: new Uint8Array([104, 101, 108, 108, 111]),
    })
  })

  it('a redirect response is answered as that response and no redirect is followed', async () => {
    expect(
      await http.send({ method: 'GET', url: 'http://127.0.0.1:61998/from', headers: [], body: nothing, timeLimitMs: 5_000 }),
    ).toStrictEqual({
      kind: 'response',
      status: 302,
      headers: [
        ['connection', 'close'],
        ['content-length', '0'],
        ['location', '/elsewhere'],
      ],
      body: new Uint8Array([]),
    })
  })

  it('a request to an unresolvable host answers a dns failure and nothing is thrown', async () => {
    expect(
      await http.send({ method: 'GET', url: 'http://unresolvable.invalid/', headers: [], body: nothing, timeLimitMs: 5_000 }),
    ).toMatchObject({ kind: 'failure', reason: 'dns' })
  })

  it('a request to a refused port answers a refused failure and nothing is thrown', async () => {
    expect(
      await http.send({ method: 'GET', url: 'http://127.0.0.1:61999/', headers: [], body: nothing, timeLimitMs: 5_000 }),
    ).toStrictEqual({ kind: 'failure', reason: 'refused', message: 'fetch failed: connect ECONNREFUSED 127.0.0.1:61999' })
  })

  it('a request whose tls handshake fails answers a tls failure and nothing is thrown', async () => {
    expect(
      await http.send({ method: 'GET', url: 'https://127.0.0.1:61998/', headers: [], body: nothing, timeLimitMs: 5_000 }),
    ).toMatchObject({ kind: 'failure', reason: 'tls' })
  })

  it('a request that outlives its time limit answers a timed-out failure', async () => {
    expect(
      await http.send({ method: 'GET', url: 'http://127.0.0.1:61998/slow', headers: [], body: nothing, timeLimitMs: 200 }),
    ).toStrictEqual({
      kind: 'failure',
      reason: 'timed-out',
      message: 'The operation was aborted due to timeout',
    })
  })
})
