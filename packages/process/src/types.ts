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

export type Ending =
  | { readonly kind: 'exited'; readonly exitCode: number }
  | { readonly kind: 'timed-out' }
  | { readonly kind: 'signalled'; readonly signal: string }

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

export type ExitCode = number & { readonly __brand: 'ExitCode' }

export interface InvalidExitCode {
  readonly kind: 'invalid-exit-code'
  readonly value: number
}

export interface OwnProcess {
  readonly setExitCode: (code: ExitCode) => void
}

export interface OwnProcessState {
  readonly exitCodes: readonly ExitCode[]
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

export interface ProcessState {
  readonly entries: readonly ProcessEntryJson[]
}
