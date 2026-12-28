export type HttpHeaders = readonly (readonly [name: string, value: string])[]

export interface HttpRequest {
  readonly method: string
  readonly url: string
  readonly headers: HttpHeaders
  readonly body: Uint8Array
  readonly timeLimitMs: number
}

export interface HttpResponse {
  readonly kind: 'response'
  readonly status: number
  readonly headers: HttpHeaders
  readonly body: Uint8Array
}

export type HttpNetworkFailureReason = 'dns' | 'refused' | 'reset' | 'tls' | 'timed-out' | 'other'

export interface HttpNetworkFailure {
  readonly kind: 'failure'
  readonly reason: HttpNetworkFailureReason
  readonly message: string
}

export type HttpExpectedExchange = { readonly kind: 'no-exchange-left' } | { readonly kind: 'next-exchange'; readonly request: HttpRequest }

export interface HttpUnmatchedFailure {
  readonly kind: 'failure'
  readonly reason: 'unmatched'
  readonly message: string
  readonly sent: HttpRequest
  readonly expected: HttpExpectedExchange
}

export type HttpFailure = HttpNetworkFailure | HttpUnmatchedFailure

export type HttpFailureReason = HttpFailure['reason']

export type HttpOutcome = HttpResponse | HttpFailure

export interface Http {
  readonly send: (request: HttpRequest) => Promise<HttpOutcome>
}

export interface HttpExchange {
  readonly request: HttpRequest
  readonly outcome: HttpOutcome
}

export interface HttpState {
  readonly exchanges: readonly HttpExchange[]
}
