export type TerminalStream = 'stdout' | 'stderr'

export type WriteOutcome = { readonly kind: 'written' } | { readonly kind: 'closed' } | { readonly kind: 'failed'; readonly reason: string }

export interface Terminal {
  readonly write: (stream: TerminalStream, text: string) => Promise<WriteOutcome>

  readonly readLine: () => Promise<string | undefined>

  readonly readAll: () => Promise<string>
}

export interface TerminalWrite {
  readonly stream: TerminalStream
  readonly text: string
}

export type TerminalWrites = { readonly kind: 'immediate' } | { readonly kind: 'held'; readonly pending: readonly TerminalWrite[] }

export interface TerminalState {
  readonly input: string
  readonly output: readonly TerminalWrite[]
  readonly closed: readonly TerminalStream[]
  readonly writes: TerminalWrites
}

export type TerminalStateField = 'state' | 'input' | 'output' | 'closed' | 'writes'

export interface TerminalStateRefusal {
  readonly kind: 'invalid-terminal-state'
  readonly field: TerminalStateField
}
