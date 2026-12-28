import { expect, it } from 'vitest'

import { afterRemoval } from './removal'

it('a container that cannot be removed is reported with the whole result', () => {
  expect(
    afterRemoval(
      'c0ffee',
      { kind: 'not-started', reason: 'permission-denied', message: 'the program docker did not start: EACCES' },
      { kind: 'not-started', reason: 'other', message: "the container engine's copy in did not succeed: no space left" },
    ),
  ).toStrictEqual({
    kind: 'container-not-removed',
    container: 'c0ffee',
    removal: { kind: 'not-started', reason: 'permission-denied', message: 'the program docker did not start: EACCES' },
    outcome: { kind: 'not-started', reason: 'other', message: "the container engine's copy in did not succeed: no space left" },
  })
})
