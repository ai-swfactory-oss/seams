import { type Err, err, ok, type Result } from '@ai-swfactory-oss/fp'

import type { TerminalState, TerminalStateField, TerminalStateRefusal, TerminalStream, TerminalWrite, TerminalWrites } from './types'

const refused = (field: TerminalStateField): Err<TerminalStateRefusal> => err({ kind: 'invalid-terminal-state', field })

const parseStream = (value: unknown, field: TerminalStateField): Result<TerminalStream, TerminalStateRefusal> =>
  value === 'stdout' || value === 'stderr' ? ok(value) : refused(field)

const parseWrite = (value: unknown, field: TerminalStateField): Result<TerminalWrite, TerminalStateRefusal> => {
  if (typeof value !== 'object' || value === null || !('stream' in value) || !('text' in value)) return refused(field)
  const stream = parseStream(value.stream, field)
  if (!stream.ok) return stream
  const { text } = value
  return typeof text === 'string' ? ok({ stream: stream.value, text }) : refused(field)
}

const parseList = <T>(
  value: unknown,
  field: TerminalStateField,
  parseItem: (item: unknown, field: TerminalStateField) => Result<T, TerminalStateRefusal>,
): Result<readonly T[], TerminalStateRefusal> => {
  if (!Array.isArray(value)) return refused(field)
  const items: T[] = []
  for (const raw of value) {
    const item = parseItem(raw, field)
    if (!item.ok) return item
    items.push(item.value)
  }
  return ok(items)
}

const parseWrites = (value: unknown): Result<TerminalWrites, TerminalStateRefusal> => {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return refused('writes')
  if (value.kind === 'immediate') return ok({ kind: 'immediate' })
  if (value.kind !== 'held' || !('pending' in value)) return refused('writes')
  const pending = parseList(value.pending, 'writes', parseWrite)
  return pending.ok ? ok({ kind: 'held', pending: pending.value }) : pending
}

export const parseTerminalState = (value: unknown): Result<TerminalState, TerminalStateRefusal> => {
  if (typeof value !== 'object' || value === null) return refused('state')
  if (!('input' in value)) return refused('input')
  const { input } = value
  if (typeof input !== 'string') return refused('input')
  if (!('output' in value)) return refused('output')
  const output = parseList(value.output, 'output', parseWrite)
  if (!output.ok) return output
  if (!('closed' in value)) return refused('closed')
  const closed = parseList(value.closed, 'closed', parseStream)
  if (!closed.ok) return closed
  if (!('writes' in value)) return refused('writes')
  const writes = parseWrites(value.writes)
  if (!writes.ok) return writes
  return ok({ input, output: output.value, closed: closed.value, writes: writes.value })
}
