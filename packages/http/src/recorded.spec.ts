import { expect, it } from 'vitest'

import { parseHttpState } from './recorded'

it('a recorded state with a body that is not base64 parses to the whole invalid state err', () => {
  expect(
    parseHttpState({
      exchanges: [
        {
          request: { method: 'GET', url: 'https://api.example/a', headers: [], body: '', timeLimitMs: 5_000 },
          outcome: { kind: 'response', status: 200, headers: [], body: '%%' },
        },
      ],
    }),
  ).toEqual({ ok: false, error: { kind: 'invalid-http-state', field: 'body' } })
})
