import { comparePaths, type TreeEntryJson } from '@ai-swfactory-oss/files'

import type { AttachedInvocationJson, InvocationJson } from './types'

const counted = (count: number): string => count.toString(10)

const prefixed = (field: string): string => `${counted(field.length)}:${field}`

const entryFields = (entry: TreeEntryJson): string[] => {
  switch (entry.kind) {
    case 'file':
      return ['file', entry.path, entry.content, entry.executable ? 'true' : 'false', counted(entry.links)]
    case 'symlink':
      return ['symlink', entry.path, entry.target]
    case 'directory':
      return ['directory', entry.path]
    case 'pipe':
      return ['pipe', entry.path]
  }
}

const programFields = (json: AttachedInvocationJson): string[] => {
  const env = Object.entries(json.env).sort(([a], [b]) => comparePaths(a, b))
  return [json.program.package, json.program.version, counted(json.args.length), ...json.args, json.cwd, counted(env.length), ...env.flat()]
}

const keyOf = (fields: readonly string[]): string => fields.map(prefixed).join('')

export const invocationKey = (json: InvocationJson): string => {
  const entries = [...json.input.entries].sort((a, b) => comparePaths(a.path, b.path))
  return keyOf([...programFields(json), counted(entries.length), ...entries.flatMap(entryFields), json.stdin, counted(json.timeLimitMs)])
}

export const attachedInvocationKey = (json: AttachedInvocationJson): string => keyOf(programFields(json))
