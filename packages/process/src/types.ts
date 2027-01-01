import type { ChangeJson, FailedChange, InvalidContent, Tree, TreeJson, TreeRefusal } from '@ai-swfactory-oss/files'

import type { OverlayChange } from './overlay'

export interface ProgramIdentity {
  readonly package: string
  readonly version: string
}

export interface NativeTargetsLocation {
  readonly anchor: string
  readonly targets: Readonly<Record<string, string>>
  readonly env: Readonly<Record<string, string>>
}

export interface ModuleEntryLocation {
  readonly anchor: string
  readonly module: string
}

export type Location = NativeTargetsLocation | ModuleEntryLocation | string

export type LocationRefusal =
  | { readonly kind: 'unknown-location'; readonly location: string }
  | { readonly kind: 'unknown-target'; readonly target: string }

export interface Invocation {
  readonly program: ProgramIdentity
  readonly location: Location
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly input: Tree
  readonly stdin: Uint8Array
  readonly timeLimitMs: number
}

export interface AttachedInvocation {
  readonly program: ProgramIdentity
  readonly location: Location
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
}

export type Ending =
  | { readonly kind: 'exited'; readonly exitCode: number }
  | { readonly kind: 'timed-out' }
  | { readonly kind: 'signalled'; readonly signal: string }

export type AttachedEnding = Exclude<Ending, { readonly kind: 'timed-out' }>

export interface Streams {
  readonly stdout: Uint8Array
  readonly stderr: Uint8Array
}

export interface NotStarted {
  readonly kind: 'not-started'
  readonly reason: NotStartedReason
  readonly message: string
}

export type RecordedExecution =
  | (Ending & Streams & { readonly changes: readonly OverlayChange[] })
  | ({ readonly kind: 'unread-changes'; readonly ending: Ending; readonly failure: FailedChange } & Streams)
  | NotStarted

export interface UnknownInvocation {
  readonly kind: 'unknown-invocation'
  readonly invocation: InvocationJson
}

export interface RepeatedInputPath {
  readonly kind: 'repeated-input-path'
  readonly invocation: InvocationJson
  readonly path: string
}

export type ExecutionRefusal = UnknownInvocation | RepeatedInputPath

export interface ContainerNotRemoved {
  readonly kind: 'container-not-removed'
  readonly container: string
  readonly removal: Execution
  readonly outcome: Execution
}

export type Execution = RecordedExecution | ExecutionRefusal | ContainerNotRemoved

export type NotStartedReason = 'not-found' | 'permission-denied' | 'unsupported-host' | 'other'

export interface Process {
  readonly execute: (invocation: Invocation) => Promise<Execution>
}

export type CollectorAnswer =
  | { readonly kind: 'written' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'failed'; readonly reason: string }

export interface OutputCollector {
  readonly write: (chunk: Uint8Array) => Promise<CollectorAnswer>
}

export type AttachedInput = { readonly kind: 'shared' } | { readonly kind: 'given'; readonly stream: AsyncIterable<Uint8Array> }

export type AttachedOutput = { readonly kind: 'shared' } | { readonly kind: 'given'; readonly collector: OutputCollector }

export interface AttachedStdio {
  readonly stdin: AttachedInput
  readonly stdout: AttachedOutput
  readonly stderr: AttachedOutput
}

export interface AttachFailed {
  readonly kind: 'attach-failed'
  readonly message: string
}

export interface UnknownAttachedInvocation {
  readonly kind: 'unknown-attached-invocation'
  readonly invocation: AttachedInvocationJson
}

export type AttachOutcome = AttachedEnding | NotStarted | AttachFailed | UnknownAttachedInvocation

export interface AttachProcess {
  readonly attach: (invocation: AttachedInvocation, stdio: AttachedStdio) => Promise<AttachOutcome>
}

export interface EndFailed {
  readonly kind: 'end-failed'
  readonly message: string
}

export type ExitCode = number & { readonly __brand: 'ExitCode' }

export interface InvalidExitCode {
  readonly kind: 'invalid-exit-code'
  readonly value: number
}

export type InterruptSignal = 'SIGINT' | 'SIGTERM'

export type InterruptOutcome =
  | { readonly kind: 'received'; readonly signal: InterruptSignal }
  | { readonly kind: 'receive-failed'; readonly message: string }

export interface OwnProcess {
  readonly setExitCode: (code: ExitCode) => void
  readonly end: (code: ExitCode) => Promise<EndFailed>
  readonly receiveInterrupt: () => Promise<InterruptOutcome>
  readonly endBySignal: (signal: string) => Promise<EndFailed>
}

export interface OwnProcessState {
  readonly exitCodes: readonly ExitCode[]
  readonly endCodes: readonly ExitCode[]
  readonly endSignals: readonly string[]
  readonly endFailed: EndFailed
  readonly interrupts: readonly InterruptOutcome[]
}

export interface InvocationJson {
  readonly program: ProgramIdentity
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly input: TreeJson
  readonly stdin: string
  readonly timeLimitMs: number
}

export interface AttachedInvocationJson {
  readonly program: ProgramIdentity
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
}

export interface InvalidStdin {
  readonly kind: 'invalid-stdin'
}

export type InvocationRefusal = LocationRefusal | TreeRefusal | InvalidStdin

export interface InvalidOutput {
  readonly kind: 'invalid-output'
  readonly stream: 'stdout' | 'stderr'
}

export type ExecutionContentRefusal = InvalidOutput | InvalidContent

export interface InvalidProcessState {
  readonly kind: 'invalid-process-state'
  readonly at: string
}

export interface PathProgramIdentity {
  readonly kind: 'path-program-identity'
  readonly at: string
  readonly program: ProgramIdentity
}

export interface MissingField {
  readonly kind: 'missing-field'
  readonly entry: number
  readonly field: 'stdin' | 'timeLimitMs'
}

export type ProcessStateError = InvalidProcessState | PathProgramIdentity | MissingField

export type OverlayChangeJson = ChangeJson | { readonly kind: 'stat'; readonly path: string; readonly executable: boolean }

export type ExecutionJson =
  | (Ending & { readonly stdout: string; readonly stderr: string; readonly changes: readonly OverlayChangeJson[] })
  | {
      readonly kind: 'unread-changes'
      readonly ending: Ending
      readonly stdout: string
      readonly stderr: string
      readonly failure: FailedChange
    }
  | NotStarted

export interface ProcessEntryJson {
  readonly invocation: InvocationJson
  readonly execution: ExecutionJson
}

export type AttachedRunJson = (AttachedEnding & { readonly stdout: string; readonly stderr: string }) | NotStarted

export interface AttachedEntryJson {
  readonly invocation: AttachedInvocationJson
  readonly attached: AttachedRunJson
}

export interface ProcessState {
  readonly entries: readonly (ProcessEntryJson | AttachedEntryJson)[]
}
