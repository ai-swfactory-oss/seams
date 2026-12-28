import { all, err, map, ok, type Result } from '@ai-swfactory-oss/fp'

import type { Location, LocationRefusal } from '../types'

const PLATFORMS: readonly string[] = ['aix', 'android', 'darwin', 'freebsd', 'linux', 'netbsd', 'openbsd', 'sunos', 'win32']
const ARCHES: readonly string[] = ['arm', 'arm64', 'ia32', 'loong64', 'mips', 'mipsel', 'ppc', 'ppc64', 'riscv64', 's390', 's390x', 'x64']
const LIBCS: readonly string[] = ['glibc', 'musl']

const ANCHOR = /^[A-Za-z][A-Za-z0-9+.-]*:/
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/

const isTargetKey = (key: string): boolean => {
  const [platform, arch, libc, ...rest] = key.split('-')
  if (platform === undefined || arch === undefined || rest.length > 0) return false
  if (!PLATFORMS.includes(platform) || !ARCHES.includes(arch)) return false
  return libc === undefined || LIBCS.includes(libc)
}

const isSegment = (segment: string): boolean => segment !== '' && segment !== '.' && segment !== '..'

const isInsidePath = (path: string): boolean => !path.includes('\\') && path.split('/').every(isSegment)

const isPackageSubpath = (specifier: string): boolean => {
  if (!isInsidePath(specifier)) return false
  const segments = specifier.split('/')
  const [first, second] = segments
  if (first === undefined) return false
  const scoped = first.startsWith('@')
  if (scoped && (first.length === 1 || second === undefined || second.startsWith('@'))) return false
  return segments.length > (scoped ? 2 : 1)
}

const hasExactly = (value: object, keys: readonly string[]): boolean => {
  const own = Object.keys(value)
  return own.length === keys.length && keys.every(key => own.includes(key))
}

type JsonValue =
  | { readonly kind: 'null' }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'array'; readonly items: readonly JsonValue[] }
  | { readonly kind: 'object'; readonly fields: readonly (readonly [string, JsonValue])[] }

interface NotJson {
  readonly kind: 'not-json'
}

const parseJsonValue = (value: unknown, ancestors: ReadonlySet<object>): Result<JsonValue, NotJson> => {
  const notJson = err<NotJson>({ kind: 'not-json' })
  if (value === null) return ok({ kind: 'null' })
  if (typeof value === 'boolean') return ok({ kind: 'boolean', value })
  if (typeof value === 'number') return Number.isFinite(value) ? ok({ kind: 'number', value }) : notJson
  if (typeof value === 'string') return ok({ kind: 'string', value })
  if (typeof value !== 'object' || ancestors.has(value)) return notJson
  const inside = new Set([...ancestors, value])
  if (Array.isArray(value)) {
    return map((items: JsonValue[]): JsonValue => ({ kind: 'array', items }))(
      all(value.map((item: unknown) => parseJsonValue(item, inside))),
    )
  }
  const entries: readonly (readonly [string, unknown])[] = Object.entries(value)
  return map((fields: (readonly [string, JsonValue])[]): JsonValue => ({ kind: 'object', fields }))(
    all(
      entries.map(([key, item]) => map((parsed: JsonValue): readonly [string, JsonValue] => [key, parsed])(parseJsonValue(item, inside))),
    ),
  )
}

const HEX = '0123456789abcdef'

const escapedChar = (char: string): string => {
  if (char === '"') return '\\"'
  if (char === '\\') return '\\\\'
  if (char === '\n') return '\\n'
  if (char === '\r') return '\\r'
  if (char === '\t') return '\\t'
  if (char === '\b') return '\\b'
  if (char === '\f') return '\\f'
  const code = char.charCodeAt(0)
  return code < 0x20 ? `\\u00${HEX.charAt(code >> 4)}${HEX.charAt(code & 0xf)}` : char
}

const codeUnitsOf = (text: string): string[] => Array.from({ length: text.length }, (_, index) => text.charAt(index))

const quoted = (text: string): string => `"${codeUnitsOf(text).map(escapedChar).join('')}"`

const renderedNumber = (value: number): string => value.toString(10)

const renderedJson = (value: JsonValue): string => {
  switch (value.kind) {
    case 'null':
      return 'null'
    case 'boolean':
      return value.value ? 'true' : 'false'
    case 'number':
      return renderedNumber(value.value)
    case 'string':
      return quoted(value.value)
    case 'array':
      return `[${value.items.map(renderedJson).join(',')}]`
    case 'object':
      return `{${value.fields.map(([key, field]) => `${quoted(key)}:${renderedJson(field)}`).join(',')}}`
  }
}

const NOT_JSON_TEXT = '<not json>'

const renderedForeign = (parsed: Result<JsonValue, NotJson>): string => {
  if (!parsed.ok) return NOT_JSON_TEXT
  return parsed.value.kind === 'string' ? parsed.value.value : renderedJson(parsed.value)
}

type StringEntries = (readonly [string, string])[]

const stringEntries = (value: unknown): Result<StringEntries, NotJson> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return err({ kind: 'not-json' })
  const entries: StringEntries = []
  for (const [key, text] of Object.entries(value)) {
    if (typeof text !== 'string') return err({ kind: 'not-json' })
    entries.push([key, text])
  }
  return ok(entries)
}

type KeySearch = { readonly kind: 'all-strings' } | { readonly kind: 'bad-key'; readonly key: string }

const targetKeySearch = (entries: StringEntries): KeySearch =>
  entries.reduce<KeySearch>((found, [key]) => (found.kind === 'bad-key' || isTargetKey(key) ? found : { kind: 'bad-key', key }), {
    kind: 'all-strings',
  })

export const checkLocation = (value: unknown): Result<Location, LocationRefusal> => {
  const refused = err<LocationRefusal>({ kind: 'unknown-location', location: renderedForeign(parseJsonValue(value, new Set())) })
  if (typeof value === 'string') return isInsidePath(value) ? ok(value) : refused
  if (typeof value !== 'object' || value === null || !('anchor' in value)) return refused
  const { anchor } = value
  if (typeof anchor !== 'string' || !ANCHOR.test(anchor)) return refused
  if ('module' in value && hasExactly(value, ['anchor', 'module'])) {
    const { module } = value
    return typeof module === 'string' && isPackageSubpath(module) ? ok({ anchor, module }) : refused
  }
  if (!('targets' in value) || !('env' in value) || !hasExactly(value, ['anchor', 'targets', 'env'])) return refused
  const targets = stringEntries(value.targets)
  const env = stringEntries(value.env)
  if (!targets.ok || !env.ok) return refused
  const search = targetKeySearch(targets.value)
  if (search.kind === 'bad-key') return err({ kind: 'unknown-target', target: search.key })
  if (!targets.value.every(([, specifier]) => isPackageSubpath(specifier))) return refused
  if (!env.value.every(([name, path]) => VARIABLE.test(name) && isInsidePath(path))) return refused
  return ok({ anchor, targets: Object.fromEntries(targets.value), env: Object.fromEntries(env.value) })
}
