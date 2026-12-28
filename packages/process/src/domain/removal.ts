import type { Execution } from '../types'

const exitedWithZero = (execution: Execution): boolean => {
  if (execution.kind === 'exited') return execution.exitCode === 0
  return execution.kind === 'unread-changes' && execution.ending.kind === 'exited' && execution.ending.exitCode === 0
}

export const afterRemoval = (container: string, removal: Execution, outcome: Execution): Execution =>
  exitedWithZero(removal) ? outcome : { kind: 'container-not-removed', container, removal, outcome }
