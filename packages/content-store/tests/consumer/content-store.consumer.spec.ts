import * as published from '@ai-swfactory-oss/content-store'
import { expect, it } from 'vitest'

it('the published content-store entry exports createContentStoreSdk and no createContentStore', () => {
  expect(Object.keys(published)).toEqual(['createContentStoreSdk'])
})
