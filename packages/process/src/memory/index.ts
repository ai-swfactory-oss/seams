import { invocationKey } from '../invocation-key'
import { executionFromJson, invocationToJson, isConsistentInput, pathProgramOf, repeatedInputPath } from '../json'
import type {
  Execution,
  ExecutionContentRefusal,
  InvocationJson,
  PathProgramIdentity,
  Process,
  ProcessState,
  RecordedExecution,
  RepeatedInputPath,
  UnknownInvocation,
} from '../types'

export { createMemoryOwnProcess, type MemoryOwnProcess } from './own-process'

export interface DuplicateInvocation {
  readonly kind: 'duplicate-invocation'
  readonly invocation: InvocationJson
}

export interface InvalidState {
  readonly kind: 'invalid-state'
  readonly at: string
}

export type MemoryProcessError = UnknownInvocation | DuplicateInvocation | PathProgramIdentity | RepeatedInputPath | InvalidState

export type MemoryProcessRefusal = Exclude<MemoryProcessError, UnknownInvocation>

export interface MemoryProcess extends Process {
  readonly state: () => ProcessState
}

export type CreatedMemoryProcess = { readonly kind: 'process'; readonly process: MemoryProcess } | MemoryProcessRefusal

type Table = { readonly kind: 'table'; readonly table: ReadonlyMap<string, RecordedExecution> } | MemoryProcessRefusal

const executionFieldOf = (refusal: ExecutionContentRefusal): string => {
  switch (refusal.kind) {
    case 'invalid-output':
      return refusal.stream
    case 'invalid-content':
      return 'changes'
  }
}

const tableOf = (state: ProcessState): Table => {
  const table = new Map<string, RecordedExecution>()
  for (const [index, entry] of state.entries.entries()) {
    const at = `entries[${index.toString(10)}]`
    const program = pathProgramOf(entry.invocation.program, `${at}.invocation.program`)
    if (!program.ok) return program.error
    const repeated = repeatedInputPath(entry.invocation)
    if (repeated.kind === 'repeated') return { kind: 'repeated-input-path', invocation: entry.invocation, path: repeated.path }
    if (!isConsistentInput(entry.invocation.input)) return { kind: 'invalid-state', at: `${at}.invocation.input` }
    const key = invocationKey(entry.invocation)
    if (table.has(key)) return { kind: 'duplicate-invocation', invocation: entry.invocation }
    const execution = executionFromJson(entry.execution)
    if (!execution.ok) return { kind: 'invalid-state', at: `${at}.execution.${executionFieldOf(execution.error)}` }
    table.set(key, execution.value)
  }
  return { kind: 'table', table }
}

type Recorded = { readonly kind: 'found'; readonly execution: RecordedExecution } | { readonly kind: 'absent' }

const ABSENT: Recorded = { kind: 'absent' }

const recordedAt = (table: ReadonlyMap<string, RecordedExecution>, key: string): Recorded =>
  [...table].reduce<Recorded>(
    (found, [held, execution]) => (found.kind === 'absent' && held === key ? { kind: 'found', execution } : found),
    ABSENT,
  )

const executionOf = (table: ReadonlyMap<string, RecordedExecution>, json: InvocationJson): Execution => {
  const repeated = repeatedInputPath(json)
  if (repeated.kind === 'repeated') return { kind: 'repeated-input-path', invocation: json, path: repeated.path }
  const recorded = recordedAt(table, invocationKey(json))
  switch (recorded.kind) {
    case 'found':
      return recorded.execution
    case 'absent':
      return { kind: 'unknown-invocation', invocation: json }
  }
}

export const createMemoryProcess = (state: ProcessState): CreatedMemoryProcess => {
  const built = tableOf(state)
  if (built.kind !== 'table') return built
  const { table } = built
  return {
    kind: 'process',
    process: {
      execute: invocation => Promise.resolve(executionOf(table, invocationToJson(invocation))),
      state: () => state,
    },
  }
}
