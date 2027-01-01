import { beforeAll, describe, expect, it } from 'vitest'

import type { OwnProcessState } from '../types'
import { createMemoryOwnProcess, type MemoryOwnProcess } from './own-process'

const UNTOUCHED: OwnProcessState = {
  exitCodes: [],
  endCodes: [],
  endSignals: [],
  endFailed: { kind: 'end-failed', message: 'this process still runs' },
  interrupts: [],
}

describe('the memory own process', () => {
  let untouched: MemoryOwnProcess

  beforeAll(() => {
    untouched = createMemoryOwnProcess(UNTOUCHED)
  })

  it('a memory own process with no setExitCode call reports no exit code', () => {
    expect(untouched.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
  })
})

describe('the interrupts of a memory own process', () => {
  let interrupted: MemoryOwnProcess
  let received: MemoryOwnProcess

  beforeAll(async () => {
    interrupted = createMemoryOwnProcess({
      ...UNTOUCHED,
      interrupts: [
        { kind: 'received', signal: 'SIGTERM' },
        { kind: 'received', signal: 'SIGINT' },
      ],
    })
    received = createMemoryOwnProcess({
      ...UNTOUCHED,
      interrupts: [
        { kind: 'received', signal: 'SIGTERM' },
        { kind: 'received', signal: 'SIGINT' },
      ],
    })
    await received.receiveInterrupt()
  })

  it('receiving an interrupt from a memory own process returns the first signal its state holds', async () => {
    expect(await interrupted.receiveInterrupt()).toStrictEqual({ kind: 'received', signal: 'SIGTERM' })
  })

  it('receiving an interrupt from a memory own process leaves only the later signals in its state', () => {
    expect(received.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [{ kind: 'received', signal: 'SIGINT' }],
    })
  })
})

describe('a memory own process ended by a signal', () => {
  let signalled: MemoryOwnProcess
  let ending: MemoryOwnProcess

  beforeAll(async () => {
    ending = createMemoryOwnProcess(UNTOUCHED)
    signalled = createMemoryOwnProcess(UNTOUCHED)
    await signalled.endBySignal('SIGINT')
  })

  it('ending a memory own process by a signal records the signal in its state', () => {
    expect(signalled.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endSignals: ['SIGINT'],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [],
    })
  })

  it('ending a memory own process by a signal returns the outcome its state holds', async () => {
    expect(await ending.endBySignal('SIGINT')).toStrictEqual({
      kind: 'end-failed',
      message: 'this process still runs',
    })
  })
})

describe('a memory own process interrupted while no call waits', () => {
  let idle: MemoryOwnProcess
  let passed: MemoryOwnProcess

  beforeAll(() => {
    idle = createMemoryOwnProcess({ ...UNTOUCHED, interrupts: [{ kind: 'received', signal: 'SIGTERM' }] })
    passed = createMemoryOwnProcess({ ...UNTOUCHED, interrupts: [{ kind: 'received', signal: 'SIGTERM' }] })
    passed.interrupt('SIGINT')
  })

  it('interrupting a memory own process while no call waits returns that none was waiting', () => {
    expect(idle.interrupt('SIGINT')).toStrictEqual({ kind: 'none-waiting' })
  })

  it('interrupting a memory own process while no call waits leaves its state as it was', () => {
    expect(passed.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [{ kind: 'received', signal: 'SIGTERM' }],
    })
  })
})

describe('a memory own process that cannot listen for an interrupt', () => {
  let failing: MemoryOwnProcess
  let failingNext: MemoryOwnProcess

  beforeAll(async () => {
    failing = createMemoryOwnProcess({ ...UNTOUCHED, interrupts: [{ kind: 'receive-failed', message: 'no listener' }] })
    failingNext = createMemoryOwnProcess({
      ...UNTOUCHED,
      interrupts: [
        { kind: 'received', signal: 'SIGINT' },
        { kind: 'receive-failed', message: 'no listener' },
      ],
    })
    await failingNext.receiveInterrupt()
  })

  it('receiving an interrupt from a memory own process returns the failure its state lists first', async () => {
    expect(await failing.receiveInterrupt()).toStrictEqual({ kind: 'receive-failed', message: 'no listener' })
  })

  it('receiving an interrupt again from a memory own process returns the failure its state lists second', async () => {
    expect(await failingNext.receiveInterrupt()).toStrictEqual({ kind: 'receive-failed', message: 'no listener' })
  })
})

describe('a memory own process that has returned a failure to listen', () => {
  let failed: MemoryOwnProcess

  beforeAll(async () => {
    failed = createMemoryOwnProcess({
      ...UNTOUCHED,
      interrupts: [
        { kind: 'receive-failed', message: 'no listener' },
        { kind: 'received', signal: 'SIGINT' },
      ],
    })
    await failed.receiveInterrupt()
  })

  it('a failure to listen that a memory own process has returned is gone from its state', () => {
    expect(failed.state()).toStrictEqual({
      exitCodes: [],
      endCodes: [],
      endSignals: [],
      endFailed: { kind: 'end-failed', message: 'this process still runs' },
      interrupts: [{ kind: 'received', signal: 'SIGINT' }],
    })
  })
})
