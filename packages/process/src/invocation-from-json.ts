import { decodeBase64 } from '@ai-swfactory-oss/bytes'
import { treeFromJson } from '@ai-swfactory-oss/files/generate'
import { map, mapErr, type Result } from '@ai-swfactory-oss/fp'

import { checkLocation } from './domain/location'
import type { InvalidStdin, Invocation, InvocationJson, InvocationRefusal, Location } from './types'

export const invocationFromJson = (json: InvocationJson, location: Location): Result<Invocation, InvocationRefusal> => {
  const checked = checkLocation(location)
  if (!checked.ok) return checked
  const input = treeFromJson(json.input)
  if (!input.ok) return input
  const stdin = mapErr((): InvalidStdin => ({ kind: 'invalid-stdin' }))(decodeBase64(json.stdin))
  return map(
    (bytes: Uint8Array): Invocation => ({
      program: json.program,
      location: checked.value,
      args: json.args,
      cwd: json.cwd,
      env: json.env,
      input: input.value,
      stdin: bytes,
      timeLimitMs: json.timeLimitMs,
    }),
  )(stdin)
}
