import type { InvalidBase64 } from '@ai-swfactory-oss/bytes'
import { all, ok, type Result } from '@ai-swfactory-oss/fp'

import { type HttpExchangeJson, type HttpRequestJson, type HttpStateJson, outcomeToJson, requestFromJson, requestToJson } from '../recorded'
import type { Http } from '../types'

export {
  type HttpExchangeJson,
  type HttpExpectedExchangeJson,
  type HttpOutcomeJson,
  type HttpRequestJson,
  type HttpResponseJson,
  type HttpStateField,
  type HttpStateInvalid,
  type HttpStateJson,
  type HttpUnmatchedFailureJson,
  outcomeToJson,
  parseHttpState,
  requestFromJson,
  requestToJson,
} from '../recorded'

export interface HttpGeneration {
  readonly requests: readonly HttpRequestJson[]
}

export const generateHttpExchanges = async (
  call: HttpGeneration,
  { ports }: { readonly ports: { readonly http: Http } },
): Promise<Result<HttpStateJson, InvalidBase64>> => {
  const requests = all(call.requests.map(requestFromJson))
  if (!requests.ok) return requests
  const exchanges: HttpExchangeJson[] = []
  for (const request of requests.value) {
    const outcome = await ports.http.send(request)
    exchanges.push({ request: requestToJson(request), outcome: outcomeToJson(outcome) })
  }
  return ok({ exchanges })
}
