import { decodeBase64, encodeBase64, type InvalidBase64 } from '@ai-swfactory-oss/bytes'
import { type Err, err, ok, type Result } from '@ai-swfactory-oss/fp'

import type {
  HttpExchange,
  HttpExpectedExchange,
  HttpHeaders,
  HttpNetworkFailure,
  HttpNetworkFailureReason,
  HttpOutcome,
  HttpRequest,
  HttpState,
} from './types'

export interface HttpRequestJson {
  readonly method: string
  readonly url: string
  readonly headers: HttpHeaders
  readonly body: string
  readonly timeLimitMs: number
}

export interface HttpResponseJson {
  readonly kind: 'response'
  readonly status: number
  readonly headers: HttpHeaders
  readonly body: string
}

export type HttpExpectedExchangeJson =
  | { readonly kind: 'no-exchange-left' }
  | { readonly kind: 'next-exchange'; readonly request: HttpRequestJson }

export interface HttpUnmatchedFailureJson {
  readonly kind: 'failure'
  readonly reason: 'unmatched'
  readonly message: string
  readonly sent: HttpRequestJson
  readonly expected: HttpExpectedExchangeJson
}

export type HttpOutcomeJson = HttpResponseJson | HttpNetworkFailure | HttpUnmatchedFailureJson

export interface HttpExchangeJson {
  readonly request: HttpRequestJson
  readonly outcome: HttpOutcomeJson
}

export interface HttpStateJson {
  readonly exchanges: readonly HttpExchangeJson[]
}

export type HttpStateField =
  | 'state'
  | 'exchanges'
  | 'exchange'
  | 'request'
  | 'sent'
  | 'expected'
  | 'method'
  | 'url'
  | 'headers'
  | 'body'
  | 'time-limit'
  | 'outcome'
  | 'status'
  | 'reason'
  | 'message'

export interface HttpStateInvalid {
  readonly kind: 'invalid-http-state'
  readonly field: HttpStateField
}

export const requestToJson = (request: HttpRequest): HttpRequestJson => ({
  method: request.method,
  url: request.url,
  headers: request.headers,
  body: encodeBase64(request.body),
  timeLimitMs: request.timeLimitMs,
})

const expectedToJson = (expected: HttpExpectedExchange): HttpExpectedExchangeJson =>
  expected.kind === 'no-exchange-left' ? expected : { kind: 'next-exchange', request: requestToJson(expected.request) }

export const outcomeToJson = (outcome: HttpOutcome): HttpOutcomeJson => {
  if (outcome.kind === 'response') return { ...outcome, body: encodeBase64(outcome.body) }
  if (outcome.reason !== 'unmatched') return outcome
  return { ...outcome, sent: requestToJson(outcome.sent), expected: expectedToJson(outcome.expected) }
}

export const requestFromJson = (json: HttpRequestJson): Result<HttpRequest, InvalidBase64> => {
  const body = decodeBase64(json.body)
  return body.ok ? ok({ method: json.method, url: json.url, headers: json.headers, body: body.value, timeLimitMs: json.timeLimitMs }) : body
}

const invalid = (field: HttpStateField): Err<HttpStateInvalid> => err({ kind: 'invalid-http-state', field })

const parseText = (value: unknown, field: HttpStateField): Result<string, HttpStateInvalid> =>
  typeof value === 'string' ? ok(value) : invalid(field)

const parseBody = (value: unknown): Result<Uint8Array, HttpStateInvalid> => {
  if (typeof value !== 'string') return invalid('body')
  const body = decodeBase64(value)
  return body.ok ? ok(body.value) : invalid('body')
}

const parseStatus = (value: unknown): Result<number, HttpStateInvalid> =>
  typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599 ? ok(value) : invalid('status')

const parseTimeLimit = (value: unknown): Result<number, HttpStateInvalid> =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? ok(value) : invalid('time-limit')

const parseNetworkReason = (value: unknown): Result<HttpNetworkFailureReason, HttpStateInvalid> =>
  value === 'dns' || value === 'refused' || value === 'reset' || value === 'tls' || value === 'timed-out' || value === 'other'
    ? ok(value)
    : invalid('reason')

const parseHeaders = (value: unknown): Result<HttpHeaders, HttpStateInvalid> => {
  if (!Array.isArray(value)) return invalid('headers')
  const items: readonly unknown[] = value
  const pairs: (readonly [string, string])[] = []
  for (const pair of items) {
    if (!Array.isArray(pair) || pair.length !== 2) return invalid('headers')
    const name: unknown = pair[0]
    const text: unknown = pair[1]
    if (typeof name !== 'string' || typeof text !== 'string') return invalid('headers')
    pairs.push([name, text])
  }
  return ok(pairs)
}

const parseRequest = (value: unknown, field: 'request' | 'sent' | 'expected'): Result<HttpRequest, HttpStateInvalid> => {
  if (typeof value !== 'object' || value === null) return invalid(field)
  const method = 'method' in value ? parseText(value.method, 'method') : invalid('method')
  if (!method.ok) return method
  const url = 'url' in value ? parseText(value.url, 'url') : invalid('url')
  if (!url.ok) return url
  const headers = 'headers' in value ? parseHeaders(value.headers) : invalid('headers')
  if (!headers.ok) return headers
  const body = 'body' in value ? parseBody(value.body) : invalid('body')
  if (!body.ok) return body
  const timeLimitMs = 'timeLimitMs' in value ? parseTimeLimit(value.timeLimitMs) : invalid('time-limit')
  if (!timeLimitMs.ok) return timeLimitMs
  return ok({ method: method.value, url: url.value, headers: headers.value, body: body.value, timeLimitMs: timeLimitMs.value })
}

const parseExpected = (value: unknown): Result<HttpExpectedExchange, HttpStateInvalid> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return invalid('expected')
  if (value.kind === 'no-exchange-left') return ok({ kind: 'no-exchange-left' })
  if (value.kind !== 'next-exchange' || !('request' in value)) return invalid('expected')
  const request = parseRequest(value.request, 'expected')
  return request.ok ? ok({ kind: 'next-exchange', request: request.value }) : request
}

const parseOutcome = (value: unknown): Result<HttpOutcome, HttpStateInvalid> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return invalid('outcome')
  if (value.kind === 'response') {
    const status = 'status' in value ? parseStatus(value.status) : invalid('status')
    if (!status.ok) return status
    const headers = 'headers' in value ? parseHeaders(value.headers) : invalid('headers')
    if (!headers.ok) return headers
    const body = 'body' in value ? parseBody(value.body) : invalid('body')
    if (!body.ok) return body
    return ok({ kind: 'response', status: status.value, headers: headers.value, body: body.value })
  }
  if (value.kind !== 'failure') return invalid('outcome')
  const message = 'message' in value ? parseText(value.message, 'message') : invalid('message')
  if (!message.ok) return message
  if (!('reason' in value)) return invalid('reason')
  if (value.reason !== 'unmatched') {
    const reason = parseNetworkReason(value.reason)
    return reason.ok ? ok({ kind: 'failure', reason: reason.value, message: message.value }) : reason
  }
  const sent = 'sent' in value ? parseRequest(value.sent, 'sent') : invalid('sent')
  if (!sent.ok) return sent
  const expected = 'expected' in value ? parseExpected(value.expected) : invalid('expected')
  if (!expected.ok) return expected
  return ok({ kind: 'failure', reason: 'unmatched', message: message.value, sent: sent.value, expected: expected.value })
}

const parseExchange = (value: unknown): Result<HttpExchange, HttpStateInvalid> => {
  if (typeof value !== 'object' || value === null) return invalid('exchange')
  const request = 'request' in value ? parseRequest(value.request, 'request') : invalid('request')
  if (!request.ok) return request
  const outcome = 'outcome' in value ? parseOutcome(value.outcome) : invalid('outcome')
  return outcome.ok ? ok({ request: request.value, outcome: outcome.value }) : outcome
}

export const parseHttpState = (value: unknown): Result<HttpState, HttpStateInvalid> => {
  if (typeof value !== 'object' || value === null) return invalid('state')
  if (!('exchanges' in value) || !Array.isArray(value.exchanges)) return invalid('exchanges')
  const raws: readonly unknown[] = value.exchanges
  const exchanges: HttpExchange[] = []
  for (const raw of raws) {
    const exchange = parseExchange(raw)
    if (!exchange.ok) return exchange
    exchanges.push(exchange.value)
  }
  return ok({ exchanges })
}
