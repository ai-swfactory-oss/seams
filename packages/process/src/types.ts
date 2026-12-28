import type { ChangeJson, DuplicatePath, FailedChange, NonEmptyDirectory, Tree, TreeJson } from '@ai-swfactory-oss/files'

import type { OverlayChange } from './domain/overlay'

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

export type CheckedLocation =
  | { readonly kind: 'location'; readonly location: Location }
  | { readonly kind: 'unknown-location'; readonly location: string }
  | { readonly kind: 'unknown-target'; readonly target: string }

export type LocationRefusal = Exclude<CheckedLocation, { readonly kind: 'location' }>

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

export type Execution =
  | (Ending & Streams & { readonly changes: readonly OverlayChange[] })
  | ({ readonly kind: 'unread-changes'; readonly ending: Ending; readonly failure: FailedChange } & Streams)
  | NotStarted

export type NotStartedReason = 'not-found' | 'permission-denied' | 'unsupported-host' | 'other'

export interface Process {
  readonly execute: (invocation: Invocation) => Promise<Execution>
}

export type ExitCode = number & { readonly __brand: 'ExitCode' }

export type CheckedExitCode =
  | { readonly kind: 'exit-code'; readonly exitCode: ExitCode }
  | { readonly kind: 'invalid-exit-code'; readonly value: number }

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

export type ProcessStateRefusal =
  | { readonly kind: 'missing-field'; readonly entry: number; readonly field: 'stdin' | 'timeLimitMs' }
  | { readonly kind: 'malformed' }

export type ParsedProcessState =
  | { readonly ok: true; readonly value: ProcessState }
  | { readonly ok: false; readonly error: ProcessStateRefusal }

export type CheckedInvocation =
  | { readonly kind: 'invocation'; readonly invocation: Invocation }
  | NonEmptyDirectory
  | DuplicatePath
  | LocationRefusal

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
