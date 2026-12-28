const VERSION_BYTE = 6
const VARIANT_BYTE = 8
const GROUPS = [4, 2, 2, 2, 6] as const

const toHex = (byte: number): string => byte.toString(16).padStart(2, '0')

const withVersionAndVariant = (byte: number, index: number): number =>
  index === VERSION_BYTE ? (byte & 0x0f) | 0x40 : index === VARIANT_BYTE ? (byte & 0x3f) | 0x80 : byte

export const formatUuidV4 = (bytes: Uint8Array): string => {
  const hex = Array.from(bytes, (byte, index) => toHex(withVersionAndVariant(byte, index)))
  const groups: string[] = []
  let offset = 0
  for (const size of GROUPS) {
    groups.push(hex.slice(offset, offset + size).join(''))
    offset += size
  }
  return groups.join('-')
}
