export interface FileEntry {
  readonly path: string
  readonly kind: 'file'
  readonly content: Uint8Array
  readonly executable: boolean
  readonly links: number
}

export interface SymlinkEntry {
  readonly path: string
  readonly kind: 'symlink'
  readonly target: string
}

export interface DirectoryEntry {
  readonly path: string
  readonly kind: 'directory'
}

export interface PipeEntry {
  readonly path: string
  readonly kind: 'pipe'
}

export type TreeEntry = FileEntry | SymlinkEntry | DirectoryEntry | PipeEntry

export interface Tree {
  readonly entries: readonly TreeEntry[]
}

export interface NonEmptyDirectory {
  readonly kind: 'non-empty-directory'
  readonly path: string
}

export interface DuplicatePath {
  readonly kind: 'duplicate-path'
  readonly path: string
}

export type CheckedTree = { readonly kind: 'tree'; readonly tree: Tree } | NonEmptyDirectory | DuplicatePath

export interface InvalidPath {
  readonly kind: 'invalid-path'
  readonly path: string
}

export interface InvalidContent {
  readonly kind: 'invalid-content'
  readonly path: string
}

export type TreeRefusal = NonEmptyDirectory | DuplicatePath | InvalidContent

export interface MalformedTreeJson {
  readonly kind: 'malformed-tree-json'
  readonly at: string
}

export interface MalformedChangesJson {
  readonly kind: 'malformed-changes-json'
  readonly at: string
}

export interface Selection {
  readonly root: string
  readonly include: readonly string[]
  readonly exclude: readonly string[]
}

export type Change =
  | { readonly kind: 'write'; readonly path: string; readonly content: Uint8Array; readonly executable: boolean }
  | { readonly kind: 'symlink'; readonly path: string; readonly target: string }
  | { readonly kind: 'delete'; readonly path: string }
  | { readonly kind: 'move'; readonly from: string; readonly to: string }
  | { readonly kind: 'link'; readonly from: string; readonly to: string }
  | { readonly kind: 'mkdir'; readonly path: string }
  | { readonly kind: 'pipe'; readonly path: string }

export type KnownChangeFailure =
  | 'invalid-path'
  | 'not-found'
  | 'not-a-directory'
  | 'is-a-directory'
  | 'exists'
  | 'permission-denied'
  | 'unsupported'

export type ChangeFailure = KnownChangeFailure | 'unrecognised'

export type FailedChange =
  | { readonly kind: 'failed'; readonly reason: KnownChangeFailure }
  | { readonly kind: 'failed'; readonly reason: 'unrecognised'; readonly code: string }

export type ChangeOutcome = { readonly kind: 'applied' } | FailedChange | { readonly kind: 'skipped' }

export type Snapshot = { readonly kind: 'snapshot'; readonly tree: Tree } | FailedChange

export type WriteLineOutcome =
  | { readonly kind: 'written' }
  | { readonly kind: 'no-reader' }
  | { readonly kind: 'failed'; readonly reason: 'not-a-pipe' }
  | FailedChange

export type PipeLine = { readonly kind: 'line'; readonly text: string } | FailedChange

export interface Files {
  readonly snapshot: (selection: Selection) => Promise<Snapshot>
  readonly apply: (changes: readonly Change[]) => Promise<readonly ChangeOutcome[]>
  readonly readLines: (path: string, options: { readonly signal: AbortSignal }) => AsyncIterable<PipeLine>
  readonly writeLine: (path: string, line: string) => Promise<WriteLineOutcome>
}

export type TreeEntryJson =
  | { readonly path: string; readonly kind: 'file'; readonly content: string; readonly executable: boolean; readonly links: number }
  | SymlinkEntry
  | DirectoryEntry
  | PipeEntry

export interface TreeJson {
  readonly entries: readonly TreeEntryJson[]
}

export type ChangeJson =
  | { readonly kind: 'write'; readonly path: string; readonly content: string; readonly executable: boolean }
  | Exclude<Change, { readonly kind: 'write' }>
