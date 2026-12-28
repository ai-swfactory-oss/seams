export interface Launch {
  readonly exitCode: number
  readonly stderr: string
}

export type NamespaceVerdict = { readonly kind: 'granted' } | { readonly kind: 'user-namespaces-unavailable'; readonly detail: string }

const DENIED_MAP_WRITE = /^unshare: .*\/proc\/self\/(?:uid_map|gid_map|setgroups)\b/u
const DENIED_CREATION = /^unshare: unshare failed: (?:Operation not permitted|No space left on device)$/u

export const launchRefusal = (launch: Launch): NamespaceVerdict => {
  if (launch.exitCode === 0) return { kind: 'granted' }
  const first = launch.stderr.split('\n', 1).join('')
  return DENIED_MAP_WRITE.test(first) || DENIED_CREATION.test(first)
    ? { kind: 'user-namespaces-unavailable', detail: first }
    : { kind: 'granted' }
}
