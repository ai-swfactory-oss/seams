import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('what the child of an in-place run gets', () => {
  it('an in-place run gets exactly the environment, working directory and stdin of its invocation', () => {
    expect({
      environment: generated.cases.filter(entry => entry.name === 'environment'),
      whereAndStdin: generated.cases.filter(entry => entry.name === 'where-and-stdin'),
    }).toStrictEqual({
      environment: [
        {
          name: 'environment',
          execution: { kind: 'exited', exitCode: 0, stdout: 'R1JFRVRJTkc9aGVsbG8K', stderr: '', changes: [] },
        },
      ],
      whereAndStdin: [
        {
          name: 'where-and-stdin',
          execution: { kind: 'exited', exitCode: 0, stdout: 'PHJvb3Q+L3N1Ygppbgo=', stderr: '', changes: [] },
        },
      ],
    })
  })
})
