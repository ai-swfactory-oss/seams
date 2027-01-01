import { fromPromise } from '../domain/result'
import { attachedInvocationKey, invocationKey } from '../invocation-key'
import {
  attachedInvocationToJson,
  type AttachedRun,
  attachedRunFromJson,
  executionFromJson,
  invocationToJson,
  isConsistentInput,
  pathProgramOf,
  repeatedInputPath,
} from '../json'
import type {
  AttachedEntryJson,
  AttachedInvocationJson,
  AttachedOutput,
  AttachedStdio,
  AttachFailed,
  AttachOutcome,
  AttachProcess,
  CollectorAnswer,
  Execution,
  ExecutionContentRefusal,
  InvocationJson,
  OutputCollector,
  PathProgramIdentity,
  Process,
  ProcessEntryJson,
  ProcessState,
  RecordedExecution,
  RepeatedInputPath,
  UnknownAttachedInvocation,
  UnknownInvocation,
} from '../types'

export { createMemoryCollector, type MemoryCollector, type MemoryCollectorState } from './collector'
export { createMemoryOwnProcess, type InterruptDelivery, type MemoryOwnProcess } from './own-process'

export interface DuplicateInvocation {
  readonly kind: 'duplicate-invocation'
  readonly invocation: InvocationJson
}

export interface DuplicateAttachedInvocation {
  readonly kind: 'duplicate-attached-invocation'
  readonly invocation: AttachedInvocationJson
}

export interface InvalidState {
  readonly kind: 'invalid-state'
  readonly at: string
}

export type MemoryProcessError =
  | UnknownInvocation
  | UnknownAttachedInvocation
  | DuplicateInvocation
  | DuplicateAttachedInvocation
  | PathProgramIdentity
  | RepeatedInputPath
  | InvalidState

export type MemoryProcessRefusal = Exclude<MemoryProcessError, UnknownInvocation | UnknownAttachedInvocation>

export interface MemoryProcess extends Process, AttachProcess {
  readonly state: () => ProcessState
}

export type CreatedMemoryProcess = { readonly kind: 'process'; readonly process: MemoryProcess } | MemoryProcessRefusal

type Table<T> = ReadonlyMap<string, T>

type Tables =
  | { readonly kind: 'tables'; readonly executions: Table<RecordedExecution>; readonly attachedRuns: Table<AttachedRun> }
  | MemoryProcessRefusal

type Row<T> = { readonly kind: 'row'; readonly key: string; readonly recorded: T } | MemoryProcessRefusal

const executionFieldOf = (refusal: ExecutionContentRefusal): string => {
  switch (refusal.kind) {
    case 'invalid-output':
      return refusal.stream
    case 'invalid-content':
      return 'changes'
  }
}

const executionRowOf = (table: Table<RecordedExecution>, entry: ProcessEntryJson, at: string): Row<RecordedExecution> => {
  const program = pathProgramOf(entry.invocation.program, `${at}.invocation.program`)
  if (!program.ok) return program.error
  const repeated = repeatedInputPath(entry.invocation)
  if (repeated.kind === 'repeated') return { kind: 'repeated-input-path', invocation: entry.invocation, path: repeated.path }
  if (!isConsistentInput(entry.invocation.input)) return { kind: 'invalid-state', at: `${at}.invocation.input` }
  const key = invocationKey(entry.invocation)
  if (table.has(key)) return { kind: 'duplicate-invocation', invocation: entry.invocation }
  const execution = executionFromJson(entry.execution)
  if (!execution.ok) return { kind: 'invalid-state', at: `${at}.execution.${executionFieldOf(execution.error)}` }
  return { kind: 'row', key, recorded: execution.value }
}

const attachedRowOf = (table: Table<AttachedRun>, entry: AttachedEntryJson, at: string): Row<AttachedRun> => {
  const program = pathProgramOf(entry.invocation.program, `${at}.invocation.program`)
  if (!program.ok) return program.error
  const key = attachedInvocationKey(entry.invocation)
  if (table.has(key)) return { kind: 'duplicate-attached-invocation', invocation: entry.invocation }
  const run = attachedRunFromJson(entry.attached)
  if (!run.ok) return { kind: 'invalid-state', at: `${at}.attached.${run.error.stream}` }
  return { kind: 'row', key, recorded: run.value }
}

const tablesOf = (state: ProcessState): Tables => {
  const executions = new Map<string, RecordedExecution>()
  const attachedRuns = new Map<string, AttachedRun>()
  for (const [index, entry] of state.entries.entries()) {
    const at = `entries[${index.toString(10)}]`
    if ('attached' in entry) {
      const row = attachedRowOf(attachedRuns, entry, at)
      if (row.kind !== 'row') return row
      attachedRuns.set(row.key, row.recorded)
    } else {
      const row = executionRowOf(executions, entry, at)
      if (row.kind !== 'row') return row
      executions.set(row.key, row.recorded)
    }
  }
  return { kind: 'tables', executions, attachedRuns }
}

type Recorded<T> = { readonly kind: 'found'; readonly recorded: T } | { readonly kind: 'absent' }

const recordedAt = <T>(table: Table<T>, key: string): Recorded<T> =>
  [...table].reduce<Recorded<T>>(
    (found, [held, recorded]) => (found.kind === 'absent' && held === key ? { kind: 'found', recorded } : found),
    { kind: 'absent' },
  )

const executionOf = (table: Table<RecordedExecution>, json: InvocationJson): Execution => {
  const repeated = repeatedInputPath(json)
  if (repeated.kind === 'repeated') return { kind: 'repeated-input-path', invocation: json, path: repeated.path }
  const found = recordedAt(table, invocationKey(json))
  switch (found.kind) {
    case 'found':
      return found.recorded
    case 'absent':
      return { kind: 'unknown-invocation', invocation: json }
  }
}

const attachFailedBy = (caught: unknown): AttachFailed => {
  if (caught instanceof Error) return { kind: 'attach-failed', message: caught.message }
  return { kind: 'attach-failed', message: 'the attached run failed with a value that is not an Error' }
}

const answerOf = async (collector: OutputCollector, bytes: Uint8Array): Promise<CollectorAnswer> => collector.write(bytes)

const replayedTo = async (output: AttachedOutput, bytes: Uint8Array): Promise<CollectorAnswer | AttachFailed> => {
  if (output.kind === 'shared' || bytes.length === 0) return { kind: 'written' }
  const answer = await fromPromise(answerOf(output.collector, bytes), attachFailedBy)
  return answer.ok ? answer.value : answer.error
}

const attachOutcomeOf = async (
  table: Table<AttachedRun>,
  json: AttachedInvocationJson,
  { stdout, stderr }: AttachedStdio,
): Promise<AttachOutcome> => {
  const found = recordedAt(table, attachedInvocationKey(json))
  if (found.kind === 'absent') return { kind: 'unknown-attached-invocation', invocation: json }
  const { recorded: run } = found
  if (run.kind === 'not-started') return run
  const toStdout = await replayedTo(stdout, run.output.stdout)
  const toStderr = await replayedTo(stderr, run.output.stderr)
  if (toStdout.kind === 'attach-failed') return toStdout
  if (toStderr.kind === 'attach-failed') return toStderr
  return run.ending
}

export const createMemoryProcess = (state: ProcessState): CreatedMemoryProcess => {
  const built = tablesOf(state)
  if (built.kind !== 'tables') return built
  const { executions, attachedRuns } = built
  return {
    kind: 'process',
    process: {
      execute: invocation => Promise.resolve(executionOf(executions, invocationToJson(invocation))),
      attach: (invocation, stdio) => attachOutcomeOf(attachedRuns, attachedInvocationToJson(invocation), stdio),
      state: () => state,
    },
  }
}
