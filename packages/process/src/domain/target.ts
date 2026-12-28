import { fromThrowing, type Result } from '@ai-swfactory-oss/fp'

import type { HostFacts } from './capture'

export type SelectedTarget =
  | { readonly kind: 'entry'; readonly target: string; readonly specifier: string }
  | { readonly kind: 'no-entry'; readonly target: string }

export const selectTarget = (facts: HostFacts, targets: Readonly<Record<string, string>>): SelectedTarget => {
  const anyLibc = `${facts.os}-${facts.arch}`
  const oneLibc = `${anyLibc}-${facts.libc}`
  const entries = Object.entries(targets)
  const found = entries.find(([key]) => key === oneLibc) ?? entries.find(([key]) => key === anyLibc)
  if (found === undefined) return { kind: 'no-entry', target: facts.os === 'linux' ? oneLibc : anyLibc }
  const [target, specifier] = found
  return { kind: 'entry', target, specifier }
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

export interface Unresolved {
  readonly kind: 'unresolved'
  readonly code: string
}

export const resolving = <T>(run: () => T extends PromiseLike<unknown> ? never : T): Result<T, Unresolved> =>
  fromThrowing<T, Unresolved>(run, caught => ({
    kind: 'unresolved',
    code: caught instanceof Error && 'code' in caught && typeof caught.code === 'string' ? caught.code : 'unknown',
  }))
