import { sameRequest } from '../domain/match'
import type { Http, HttpExchange, HttpExpectedExchange, HttpOutcome, HttpRequest, HttpState, HttpUnmatchedFailure } from '../types'

export interface MemoryHttp extends Http {
  readonly state: () => HttpState
}

const unmatched = (sent: HttpRequest, expected: HttpExpectedExchange): HttpUnmatchedFailure => ({
  kind: 'failure',
  reason: 'unmatched',
  message:
    expected.kind === 'no-exchange-left'
      ? `no exchange is left for ${sent.method} ${sent.url}`
      : `${sent.method} ${sent.url} is not the next exchange, ${expected.request.method} ${expected.request.url}`,
  sent,
  expected,
})

export const createMemoryHttp = (initial: HttpState): MemoryHttp => {
  let exchanges: readonly HttpExchange[] = [...initial.exchanges]
  const answer = (sent: HttpRequest): HttpOutcome => {
    const [next, ...rest] = exchanges
    if (next === undefined) return unmatched(sent, { kind: 'no-exchange-left' })
    if (!sameRequest(sent, next.request)) return unmatched(sent, { kind: 'next-exchange', request: next.request })
    exchanges = rest
    return next.outcome
  }
  return {
    send: request => Promise.resolve(answer(request)),
    state: () => ({ exchanges }),
  }
}
