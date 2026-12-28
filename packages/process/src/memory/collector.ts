import { encodeBase64 } from '@ai-swfactory-oss/bytes'

import type { OutputCollector } from '../types'

export interface MemoryCollectorState {
  readonly written: readonly string[]
}

export interface MemoryCollector extends OutputCollector {
  readonly state: () => MemoryCollectorState
}

export const createMemoryCollector = (state: MemoryCollectorState): MemoryCollector => {
  let current = state
  return {
    write: chunk => {
      current = { written: [...current.written, encodeBase64(chunk)] }
      return Promise.resolve({ kind: 'written' })
    },
    state: () => current,
  }
}
