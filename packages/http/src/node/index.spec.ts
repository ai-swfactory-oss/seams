import { beforeAll, describe, expect, it } from 'vitest'

import generated from '../../tests/generated/node-exchanges.json'

interface RecordedRequest {
  readonly method: string
  readonly url: string
  readonly headers: readonly (readonly string[])[]
  readonly body: string
}

interface RecordedOutcome {
  readonly kind: string
  readonly reason?: string | undefined
  readonly message?: string | undefined
}

interface RecordedCase {
  readonly name: string
  readonly state: {
    readonly exchanges: readonly { readonly request: { readonly timeLimitMs: number }; readonly outcome: RecordedOutcome }[]
  }
  readonly received: readonly RecordedRequest[]
}

interface Received extends RecordedRequest {
  readonly name: string
}

interface Answered {
  readonly name: string
  readonly urls: readonly string[]
  readonly outcomes: readonly RecordedOutcome[]
}

interface Failed {
  readonly name: string
  readonly timeLimitMs: number
  readonly kind: string
  readonly reason: string | undefined
  readonly message: string
}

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

describe('the recorded exchanges of the node http adapter', () => {
  let sent: readonly Received[]
  let answered: readonly Answered[]
  let failed: readonly Failed[]

  beforeAll(() => {
    const cases: readonly RecordedCase[] = generated.cases
    sent = cases.flatMap(({ name, received }) =>
      received.map(({ method, url, headers, body }) => ({
        name,
        method,
        url,
        headers: headers.filter(header => !PLATFORM_ADDED_HEADERS.some(added => header[0] === added)),
        body,
      })),
    )
    answered = cases.map(({ name, state, received }) => ({
      name,
      urls: received.map(request => request.url),
      outcomes: state.exchanges.map(exchange => exchange.outcome),
    }))
    failed = cases.flatMap(({ name, state }) =>
      state.exchanges.map(({ request, outcome }) => ({
        name,
        timeLimitMs: request.timeLimitMs,
        kind: outcome.kind,
        reason: outcome.reason,
        message: typeof outcome.message,
      })),
    )
  })

  it('the node adapter sends a request with exactly its method, url, headers and body', () => {
    expect(sent.filter(entry => entry.name === 'a request sent exactly as given')).toEqual([
      {
        name: 'a request sent exactly as given',
        method: 'POST',
        url: '/items?q=1',
        headers: [
          ['content-type', 'application/json'],
          ['x-trace', 'abc'],
        ],
        body: 'eyJhIjoxfQ==',
      },
    ])
  })

  it("the node adapter answers the response's status, headers and body", () => {
    expect(answered.filter(entry => entry.name === 'a response answered as received')).toEqual([
      {
        name: 'a response answered as received',
        urls: ['/answer'],
        outcomes: [
          {
            kind: 'response',
            status: 201,
            headers: [
              ['connection', 'close'],
              ['content-length', '5'],
              ['content-type', 'text/plain'],
              ['x-answer', '42'],
            ],
            body: 'aGVsbG8=',
          },
        ],
      },
    ])
  })

  it('a redirect response is answered as that response and no redirect is followed', () => {
    expect(answered.filter(entry => entry.name === 'a redirect answered as that response')).toEqual([
      {
        name: 'a redirect answered as that response',
        urls: ['/from'],
        outcomes: [
          {
            kind: 'response',
            status: 302,
            headers: [
              ['connection', 'close'],
              ['content-length', '0'],
              ['location', '/elsewhere'],
            ],
            body: '',
          },
        ],
      },
    ])
  })

  it('a request to an unresolvable host answers a dns failure and nothing is thrown', () => {
    expect(failed.filter(entry => entry.name === 'a request to an unresolvable host')).toEqual([
      { name: 'a request to an unresolvable host', timeLimitMs: 5_000, kind: 'failure', reason: 'dns', message: 'string' },
    ])
  })

  it('a request to a refused port answers a refused failure and nothing is thrown', () => {
    expect(failed.filter(entry => entry.name === 'a request to a refused port')).toEqual([
      { name: 'a request to a refused port', timeLimitMs: 5_000, kind: 'failure', reason: 'refused', message: 'string' },
    ])
  })

  it('a request whose tls handshake fails answers a tls failure and nothing is thrown', () => {
    expect(failed.filter(entry => entry.name === 'a request whose tls handshake fails')).toEqual([
      { name: 'a request whose tls handshake fails', timeLimitMs: 5_000, kind: 'failure', reason: 'tls', message: 'string' },
    ])
  })

  it('a request that outlives its time limit answers a timed-out failure', () => {
    expect(failed.filter(entry => entry.name === 'a request that outlives its time limit')).toEqual([
      { name: 'a request that outlives its time limit', timeLimitMs: 200, kind: 'failure', reason: 'timed-out', message: 'string' },
    ])
  })
})
