import { map, pipe } from '@ai-swfactory-oss/fp'
import { UUID_BYTE_COUNT } from '@ai-swfactory-oss/random'

import { formatUuidV4 } from './domain/uuid'
import type { Ids, IdsData, IdsPorts } from './types'

export const createIdsSdk = (_data: IdsData, { random }: IdsPorts): Ids => ({
  uuid: () => pipe(random.bytes(UUID_BYTE_COUNT), map(formatUuidV4)),
})
