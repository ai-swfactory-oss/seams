import type { Result } from '@ai-swfactory-oss/fp'
import type { Random, RandomUnavailable } from '@ai-swfactory-oss/random'

export type IdsData = Readonly<Record<never, never>>

export interface IdsPorts {
  readonly random: Random
}

export interface Ids {
  readonly uuid: () => Result<string, RandomUnavailable>
}
