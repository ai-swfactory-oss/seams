import { err, fromThrowing, ok, type Result } from '../domain/result'
import type { Http, HttpNetworkFailure, HttpNetworkFailureReason, HttpOutcome, HttpRequest } from '../types'

const DNS = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NONAME', 'EAI_FAIL'])
const REFUSED = new Set(['ECONNREFUSED'])
const RESET = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CLOSED'])
const TIMED_OUT = new Set(['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'])
const TLS = new Set([
  'EPROTO',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
])

const reasonOfCode = (code: string): HttpNetworkFailureReason => {
  if (DNS.has(code)) return 'dns'
  if (REFUSED.has(code)) return 'refused'
  if (RESET.has(code)) return 'reset'
  if (TIMED_OUT.has(code)) return 'timed-out'
  if (TLS.has(code) || code.startsWith('ERR_SSL_') || code.startsWith('ERR_TLS_')) return 'tls'
  return 'other'
}

const networkFailure = (reason: HttpNetworkFailureReason, message: string): HttpNetworkFailure => ({ kind: 'failure', reason, message })

const NOT_AN_ERROR: HttpNetworkFailure = networkFailure('other', 'fetch failed with a value that is not an error')

const parseNetworkFailure = (caught: unknown): Result<HttpNetworkFailure, HttpNetworkFailure> => {
  if (typeof caught !== 'object' || caught === null || !('message' in caught) || typeof caught.message !== 'string') {
    return err(NOT_AN_ERROR)
  }
  const { message } = caught
  if ('name' in caught && (caught.name === 'TimeoutError' || caught.name === 'AbortError')) return ok(networkFailure('timed-out', message))
  const ownReason = 'code' in caught && typeof caught.code === 'string' ? reasonOfCode(caught.code) : 'other'
  if (!('cause' in caught) || typeof caught.cause !== 'object' || caught.cause === null) return ok(networkFailure(ownReason, message))
  const cause = caught.cause
  const reason = 'code' in cause && typeof cause.code === 'string' ? reasonOfCode(cause.code) : ownReason
  const detailed = 'message' in cause && typeof cause.message === 'string' ? `${message}: ${cause.message}` : message
  return ok(networkFailure(reason, detailed))
}

const failureOf = (parsed: Result<HttpNetworkFailure, HttpNetworkFailure>): HttpNetworkFailure => (parsed.ok ? parsed.value : parsed.error)

const failureBy = (caught: unknown): HttpNetworkFailure => failureOf(parseNetworkFailure(caught))

const send = (request: HttpRequest): Promise<HttpOutcome> => {
  const limit = fromThrowing((): AbortSignal => AbortSignal.timeout(request.timeLimitMs), failureBy)
  if (!limit.ok) return Promise.resolve(limit.error)
  return fetch(request.url, {
    method: request.method,
    headers: request.headers.map(([name, value]): [string, string] => [name, value]),
    ...(request.body.length === 0 ? {} : { body: request.body }),
    redirect: 'manual',
    signal: limit.value,
  })
    .then(response =>
      response.bytes().then(
        (body): HttpOutcome => ({
          kind: 'response',
          status: response.status,
          headers: [...response.headers],
          body,
        }),
      ),
    )
    .catch(failureBy)
}

export const createNodeHttp = (): Http => ({ send })
