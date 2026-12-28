import * as published from '@ai-swfactory-oss/logging'
import { beforeAll, describe, expect, it } from 'vitest'

describe('the published logging entry', () => {
  let names: string[]

  beforeAll(() => {
    names = Object.keys(published)
  })

  it('the published logging entry exports createLoggingSdk, formatRecord and lineStyleOf, and no createLogging', () => {
    expect(names.sort()).toEqual(['createLoggingSdk', 'formatRecord', 'lineStyleOf'])
  })
})
