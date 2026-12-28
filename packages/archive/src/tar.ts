import { concatBytes } from '@ai-swfactory-oss/bytes'
import type { Tree, TreeEntry } from '@ai-swfactory-oss/files'

import { BLOCK, NAME, PREFIX, type TarTypeFlag } from './tar-format'

const encoder = new TextEncoder()

const PADDING = new Uint8Array(512)

const MODES: Readonly<Record<TreeEntry['kind'], number>> = { file: 0o644, symlink: 0o777, directory: 0o755, pipe: 0o644 }
const TYPES: Readonly<Record<TreeEntry['kind'], TarTypeFlag>> = { file: '0', symlink: '2', directory: '5', pipe: '6' }

const modeOf = (entry: TreeEntry): number => (entry.kind === 'file' && entry.executable ? 0o755 : MODES[entry.kind])

const octal = (value: number, width: number): string => `${value.toString(8).padStart(width - 1, '0')}\0`

const put = (block: Uint8Array, at: number, width: number, text: string | Uint8Array): void => {
  block.set((typeof text === 'string' ? encoder.encode(text) : text).subarray(0, width), at)
}

interface HeaderFields {
  readonly name: Uint8Array
  readonly prefix: Uint8Array
  readonly mode: number
  readonly size: number
  readonly type: TarTypeFlag
  readonly linkname: Uint8Array
}

const headerOf = (fields: HeaderFields): Uint8Array => {
  const block = new Uint8Array(512)
  put(block, 0, NAME, fields.name)
  put(block, 100, 8, octal(fields.mode, 8))
  put(block, 108, 8, octal(0, 8))
  put(block, 116, 8, octal(0, 8))
  put(block, 124, 12, octal(fields.size, 12))
  put(block, 136, 12, octal(0, 12))
  put(block, 148, 8, '        ')
  put(block, 156, 1, fields.type)
  put(block, 157, NAME, fields.linkname)
  put(block, 257, 6, 'ustar\0')
  put(block, 263, 2, '00')
  put(block, 345, PREFIX, fields.prefix)
  const sum = block.reduce((total, byte) => total + byte, 0)
  put(block, 148, 8, `${sum.toString(8).padStart(6, '0')}\0 `)
  return block
}

const padded = (data: Uint8Array): Uint8Array[] => {
  const rest = data.length % BLOCK
  if (rest === 0) return [data]
  return [data, PADDING.subarray(rest)]
}

const paxRecord = (key: string, value: string): string => {
  const body = ` ${key}=${value}\n`
  const bodyLength = encoder.encode(body).length
  let length = bodyLength + 1
  while (String(length).length + bodyLength !== length) length = String(length).length + bodyLength
  return String(length) + body
}

interface NameSplit {
  readonly name: Uint8Array
  readonly prefix: Uint8Array
}

const splitName = (path: Uint8Array): NameSplit | undefined => {
  if (path.length <= NAME) return { name: path, prefix: new Uint8Array() }
  for (let at = Math.min(path.length - 1, PREFIX); at > 0; at -= 1) {
    if (path[at] === 0x2f && path.length - at - 1 <= NAME && path.length - at - 1 > 0) {
      return { name: path.subarray(at + 1), prefix: path.subarray(0, at) }
    }
  }
  return undefined
}

const blocksOf = (entry: TreeEntry): Uint8Array[] => {
  const path = encoder.encode(entry.kind === 'directory' ? `${entry.path}/` : entry.path)
  const target = encoder.encode(entry.kind === 'symlink' ? entry.target : '')
  const split = splitName(path)
  const records = [
    ...(split === undefined ? [paxRecord('path', entry.kind === 'directory' ? `${entry.path}/` : entry.path)] : []),
    ...(target.length > NAME && entry.kind === 'symlink' ? [paxRecord('linkpath', entry.target)] : []),
  ]
  const pax =
    records.length === 0
      ? []
      : (() => {
          const data = encoder.encode(records.join(''))
          const name = encoder.encode('PaxHeader')
          return [
            headerOf({ name, prefix: new Uint8Array(), mode: 0o644, size: data.length, type: 'x', linkname: new Uint8Array() }),
            ...padded(data),
          ]
        })()
  const content = entry.kind === 'file' ? entry.content : new Uint8Array()
  const header = headerOf({
    name: split?.name ?? path.subarray(0, NAME),
    prefix: split?.prefix ?? new Uint8Array(),
    mode: modeOf(entry),
    size: content.length,
    type: TYPES[entry.kind],
    linkname: target.subarray(0, NAME),
  })
  return [...pax, header, ...padded(content)]
}

export const packTar = (tree: Tree): Uint8Array => concatBytes([...tree.entries.flatMap(blocksOf), new Uint8Array(1024)])
