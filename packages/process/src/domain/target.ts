import { err, ok, type Result } from '@ai-swfactory-oss/fp'

import type { HostFacts } from '../capture'

export interface SelectedTarget {
  readonly target: string
  readonly specifier: string
}

export interface NoTargetEntry {
  readonly kind: 'no-entry'
  readonly target: string
}

export const selectTarget = (facts: HostFacts, targets: Readonly<Record<string, string>>): Result<SelectedTarget, NoTargetEntry> => {
  const anyLibc = `${facts.os}-${facts.arch}`
  const oneLibc = `${anyLibc}-${facts.libc}`
  const entries = Object.entries(targets)
  const found = entries.find(([key]) => key === oneLibc) ?? entries.find(([key]) => key === anyLibc)
  if (found === undefined) return err({ kind: 'no-entry', target: facts.os === 'linux' ? oneLibc : anyLibc })
  const [target, specifier] = found
  return ok({ target, specifier })
}

export interface PackageFile {
  readonly name: string
  readonly file: readonly string[]
}

export const packageFileOf = (specifier: string): PackageFile => {
  const segments = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  return { name: segments.slice(0, nameLength).join('/'), file: segments.slice(nameLength) }
}
