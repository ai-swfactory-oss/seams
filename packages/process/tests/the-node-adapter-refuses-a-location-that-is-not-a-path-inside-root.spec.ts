import { describe, expect, it } from 'vitest'

import generated from './generated/node-results.json'

describe('the node adapter on a location that is not a path inside root', () => {
  it('a location that is not a path inside root is refused as data naming the location', () => {
    expect({
      outside: generated.cases.filter(entry => entry.name === 'refuses-location-outside-root'),
      nativeTargets: generated.cases.filter(entry => entry.name === 'refuses-native-targets-location'),
      moduleEntry: generated.cases.filter(entry => entry.name === 'refuses-module-entry-location'),
    }).toStrictEqual({
      outside: [
        {
          name: 'refuses-location-outside-root',
          execution: { kind: 'not-started', reason: 'other', message: 'the location ../outside.sh is outside the root <root>' },
        },
      ],
      nativeTargets: [
        {
          name: 'refuses-native-targets-location',
          execution: {
            kind: 'not-started',
            reason: 'other',
            message:
              'the node adapter runs only a path inside its root, and {"anchor":"file:///app/node_modules/@ai-swfactory-oss/yamllint/dist/index.js","targets":{"linux-x64-glibc":"@ai-swfactory-oss/yamllint-linux-x64-glibc/bin/yamllint","darwin-arm64":"@ai-swfactory-oss/yamllint-darwin-arm64/bin/yamllint"},"env":{}} is not one',
          },
        },
      ],
      moduleEntry: [
        {
          name: 'refuses-module-entry-location',
          execution: {
            kind: 'not-started',
            reason: 'other',
            message: 'the node adapter runs only a path inside its root, and {"anchor":"file:///x/index.js","module":"bin"} is not one',
          },
        },
      ],
    })
  })
})
