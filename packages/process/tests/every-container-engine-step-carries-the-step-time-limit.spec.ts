import { describe, expect, it } from 'vitest'

import { createContainerProcess } from '../src/container/index'
import { createMemoryProcess } from '../src/memory/index'
import { dataFor, DOCKER, LINT_EXECUTION, lintRun, RUN } from './container-fixtures'

describe('every container engine step', () => {
  it("every container engine step carries the container adapter's step time limit", async () => {
    const engine = createMemoryProcess({ entries: lintRun(DOCKER) })
    const container = createContainerProcess(dataFor(DOCKER), { process: engine })
    expect({
      outcome: await container.execute(RUN),
      timeLimits: engine.state().entries.map(entry => entry.invocation.timeLimitMs),
    }).toStrictEqual({
      outcome: LINT_EXECUTION,
      timeLimits: [60000, 60000, 60000, 30000, 60000, 60000, 60000, 60000],
    })
  })
})
