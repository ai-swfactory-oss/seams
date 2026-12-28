import { expect, it } from 'vitest'

import { parseProcessState } from './json'

const WITHOUT_STDIN = {
  entries: [
    {
      invocation: {
        program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
        args: ['-f', 'parsable', 'a.yaml'],
        cwd: '',
        env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
        input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 }] },
        timeLimitMs: 30000,
      },
      execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [] },
    },
  ],
}

const WITHOUT_A_TIME_LIMIT = {
  entries: [
    {
      invocation: {
        program: { package: '@ai-swfactory-oss/yamllint', version: '1.37.1' },
        args: ['-f', 'parsable', 'a.yaml'],
        cwd: '',
        env: { LANG: 'C.UTF-8', HOME: '/nonexistent' },
        input: { entries: [{ path: 'a.yaml', kind: 'file', content: 'YTogMQo=', executable: false, links: 1 }] },
        stdin: '',
      },
      execution: { kind: 'exited', exitCode: 0, stdout: '', stderr: '', changes: [] },
    },
  ],
}

it('an invocation without stdin is refused as data naming the missing field', () => {
  expect(parseProcessState(WITHOUT_STDIN)).toEqual({ ok: false, error: { kind: 'missing-field', entry: 0, field: 'stdin' } })
})

it('an invocation without a time limit is refused as data naming the missing field', () => {
  expect(parseProcessState(WITHOUT_A_TIME_LIMIT)).toEqual({ ok: false, error: { kind: 'missing-field', entry: 0, field: 'timeLimitMs' } })
})
