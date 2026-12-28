import { concatBytes, encodeBase64 } from '@ai-swfactory-oss/bytes'

import { checkLocation } from '../domain/location'
import { invocationFromJson } from '../invocation-from-json'
import { executionToJson } from '../json'
import type {
  AttachedEntryJson,
  AttachedInvocation,
  AttachedInvocationJson,
  AttachFailed,
  AttachProcess,
  ContainerNotRemoved,
  ExecutionRefusal,
  Invocation,
  InvocationJson,
  InvocationRefusal,
  Location,
  LocationRefusal,
  OutputCollector,
  Process,
  ProcessEntryJson,
  ProcessState,
  UnknownAttachedInvocation,
} from '../types'

export { checkLocation } from '../domain/location'
export { invocationFromJson } from '../invocation-from-json'
export { executionFromJson, executionToJson, invocationToJson, parseProcessState } from '../json'

export interface ProcessRun {
  readonly invocation: InvocationJson
  readonly location: Location
}

export interface ProcessGeneration {
  readonly runs: readonly ProcessRun[]
}

export type RefusedRun = (InvocationRefusal | ExecutionRefusal | ContainerNotRemoved) & { readonly run: number }

export type GeneratedProcessEntries = { readonly kind: 'entries'; readonly state: ProcessState } | RefusedRun

export interface AttachedProcessRun {
  readonly invocation: AttachedInvocationJson
  readonly location: Location
}

export interface AttachedGeneration {
  readonly runs: readonly AttachedProcessRun[]
}

export type RefusedAttachedRun = (LocationRefusal | AttachFailed | UnknownAttachedInvocation) & { readonly run: number }

export type GeneratedAttachedEntries = { readonly kind: 'entries'; readonly state: ProcessState } | RefusedAttachedRun

interface CheckedRun {
  readonly json: InvocationJson
  readonly invocation: Invocation
}

type CheckedRuns = { readonly kind: 'runs'; readonly runs: readonly CheckedRun[] } | RefusedRun

const checkedRunsOf = (runs: readonly ProcessRun[]): CheckedRuns => {
  const checkedRuns: CheckedRun[] = []
  for (const [index, run] of runs.entries()) {
    const checked = invocationFromJson(run.invocation, run.location)
    if (!checked.ok) return { ...checked.error, run: index + 1 }
    checkedRuns.push({ json: run.invocation, invocation: checked.value })
  }
  return { kind: 'runs', runs: checkedRuns }
}

export const generateProcessEntries = async (
  call: ProcessGeneration,
  ports: { readonly process: Process },
): Promise<GeneratedProcessEntries> => {
  const checked = checkedRunsOf(call.runs)
  if (checked.kind !== 'runs') return checked
  const entries: ProcessEntryJson[] = []
  for (const [index, run] of checked.runs.entries()) {
    const execution = await ports.process.execute(run.invocation)
    if (execution.kind === 'unknown-invocation' || execution.kind === 'repeated-input-path' || execution.kind === 'container-not-removed') {
      return { ...execution, run: index + 1 }
    }
    entries.push({ invocation: run.json, execution: executionToJson(execution) })
  }
  return { kind: 'entries', state: { entries } }
}

interface CheckedAttachedRun {
  readonly json: AttachedInvocationJson
  readonly invocation: AttachedInvocation
}

type CheckedAttachedRuns = { readonly kind: 'runs'; readonly runs: readonly CheckedAttachedRun[] } | RefusedAttachedRun

const checkedAttachedRunsOf = (runs: readonly AttachedProcessRun[]): CheckedAttachedRuns => {
  const checkedRuns: CheckedAttachedRun[] = []
  for (const [index, { invocation: json, location }] of runs.entries()) {
    const checked = checkLocation(location)
    if (!checked.ok) return { ...checked.error, run: index + 1 }
    const { program, args, cwd, env } = json
    checkedRuns.push({ json, invocation: { program, location: checked.value, args, cwd, env } })
  }
  return { kind: 'runs', runs: checkedRuns }
}

const EMPTY_STDIN: AsyncIterable<Uint8Array> = {
  [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true, value: undefined }) }),
}

const keptIn = (chunks: Uint8Array[]): OutputCollector => ({
  write: chunk => {
    chunks.push(chunk)
    return Promise.resolve({ kind: 'written' })
  },
})

export const generateAttachedEntries = async (
  call: AttachedGeneration,
  ports: { readonly process: AttachProcess },
): Promise<GeneratedAttachedEntries> => {
  const checked = checkedAttachedRunsOf(call.runs)
  if (checked.kind !== 'runs') return checked
  const entries: AttachedEntryJson[] = []
  for (const [index, { json, invocation }] of checked.runs.entries()) {
    const stdout: Uint8Array[] = []
    const stderr: Uint8Array[] = []
    const outcome = await ports.process.attach(invocation, {
      stdin: { kind: 'given', stream: EMPTY_STDIN },
      stdout: { kind: 'given', collector: keptIn(stdout) },
      stderr: { kind: 'given', collector: keptIn(stderr) },
    })
    if (outcome.kind === 'attach-failed' || outcome.kind === 'unknown-attached-invocation') return { ...outcome, run: index + 1 }
    if (outcome.kind === 'not-started') entries.push({ invocation: json, attached: outcome })
    else {
      const output = { stdout: encodeBase64(concatBytes(stdout)), stderr: encodeBase64(concatBytes(stderr)) }
      entries.push({ invocation: json, attached: { ...outcome, ...output } })
    }
  }
  return { kind: 'entries', state: { entries } }
}
