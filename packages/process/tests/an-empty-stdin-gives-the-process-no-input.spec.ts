import { describe, expect, it } from 'vitest'

import { createContainerProcess } from '../src/container/index'
import { createMemoryProcess } from '../src/memory/index'
import { dataFor, DOCKER, LINT_EXECUTION, lintRun, RUN } from './container-fixtures'

describe('an empty stdin', () => {
  it('an empty stdin gives the process no input', async () => {
    const engine = createMemoryProcess({ entries: lintRun(DOCKER) })
    const container = createContainerProcess(dataFor(DOCKER), { process: engine })
    expect({
      outcome: await container.execute(RUN),
      interactive: engine.state().entries.map(entry => entry.invocation.args.includes('-i')),
      emptyStdin: engine.state().entries.map(entry => entry.invocation.stdin === ''),
    }).toStrictEqual({
      outcome: LINT_EXECUTION,
      interactive: [false, false, false, false, false, false, false, false],
      emptyStdin: [true, true, false, true, true, true, true, true],
    })
  })
})
