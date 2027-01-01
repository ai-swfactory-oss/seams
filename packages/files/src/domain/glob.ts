const expandBraces = (pattern: string): string[] => {
  let open = -1
  let depth = 0
  const commas: number[] = []
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (open === -1) {
      if (char === '{') {
        open = index
        depth = 1
      }
      continue
    }
    if (char === '{') depth += 1
    else if (char === ',' && depth === 1) commas.push(index)
    else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        const head = pattern.slice(0, open)
        const tail = pattern.slice(index + 1)
        const bounds = [open, ...commas, index]
        const options = bounds.slice(0, -1).map((start, at) => pattern.slice(start + 1, bounds[at + 1]))
        return options.flatMap(option => expandBraces(`${head}${option}${tail}`))
      }
    }
  }
  return [pattern]
}

type Token = { readonly kind: 'literal'; readonly char: string } | { readonly kind: 'one' } | { readonly kind: 'any' }

type Part = { readonly kind: 'segment'; readonly tokens: readonly Token[] } | { readonly kind: 'segments' }

const ONE: Token = { kind: 'one' }

const ANY: Token = { kind: 'any' }

const SEGMENTS: Part = { kind: 'segments' }

const tokensOf = (segment: string): Token[] => {
  const tokens: Token[] = []
  let escaped = false
  for (const char of Array.from(segment)) {
    if (escaped) {
      tokens.push({ kind: 'literal', char })
      escaped = false
    } else if (char === '\\') escaped = true
    else tokens.push(char === '*' ? ANY : char === '?' ? ONE : { kind: 'literal', char })
  }
  if (escaped) tokens.push({ kind: 'literal', char: '\\' })
  return tokens
}

const partsOf = (pattern: string): Part[] =>
  pattern
    .split('/')
    .filter(segment => segment !== '' && segment !== '.')
    .map((segment): Part => (segment === '**' ? SEGMENTS : { kind: 'segment', tokens: tokensOf(segment) }))

const skips = (count: number): number[] => Array.from({ length: count + 1 }, (_, skip) => skip)

const charsMatch = (tokens: readonly Token[], chars: readonly string[]): boolean => {
  const [token, ...rest] = tokens
  if (token === undefined) return chars.length === 0
  if (token.kind === 'any') return skips(chars.length).some(skip => charsMatch(rest, chars.slice(skip)))
  const [char] = chars
  if (char === undefined) return false
  return (token.kind === 'one' || token.char === char) && charsMatch(rest, chars.slice(1))
}

const segmentsMatch = (parts: readonly Part[], segments: readonly string[]): boolean => {
  const [part, ...rest] = parts
  if (part === undefined) return segments.length === 0
  if (part.kind === 'segments') return skips(segments.length).some(skip => segmentsMatch(rest, segments.slice(skip)))
  const [segment] = segments
  if (segment === undefined) return false
  return charsMatch(part.tokens, Array.from(segment)) && segmentsMatch(rest, segments.slice(1))
}

const reachesBelow = (parts: readonly Part[], segments: readonly string[]): boolean => {
  const [part, ...rest] = parts
  if (part === undefined) return false
  if (part.kind === 'segments') return true
  const [segment] = segments
  if (segment === undefined) return true
  return charsMatch(part.tokens, Array.from(segment)) && reachesBelow(rest, segments.slice(1))
}

export const createGlobFolderMatcher = (pattern: string): ((folder: string) => boolean) => {
  const alternatives = expandBraces(pattern).map(partsOf)
  return folder => {
    const segments = folder.split('/')
    return alternatives.some(parts => reachesBelow(parts, segments))
  }
}

export const createGlobMatcher = (pattern: string): ((path: string) => boolean) => {
  const alternatives = expandBraces(pattern).map(partsOf)
  return path => {
    const segments = path === '' ? [] : path.split('/')
    return alternatives.some(parts => segmentsMatch(parts, segments))
  }
}
