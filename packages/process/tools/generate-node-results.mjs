import {
  accessSync,
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createNodeFiles } from '@ai-swfactory-oss/files/node'

const HERE = dirname(fileURLToPath(import.meta.url))
const PACKAGE = join(HERE, '..')
const OUTPUT = join(PACKAGE, 'tests', 'generated', 'node-results.json')

if (process.getuid() === 0) throw new Error('the generator must not run as root: its mode-000 cases would still be readable')
for (const path of ['/usr/bin/env', '/bin/cat', '/bin/sleep', '/bin/chmod', '/bin/mkdir', '/usr/bin/touch']) {
  try {
    accessSync(path, constants.X_OK)
  } catch {
    throw new Error(`the generator needs ${path}`)
  }
}

const HOST = { os: 'darwin', arch: 'arm64' }

const INVOCATION = {
  program: { package: 'run', version: '1.0.0' },
  location: 'run.sh',
  args: [],
  cwd: '',
  env: {},
  input: { entries: [] },
  stdin: new Uint8Array(),
  timeLimitMs: 10000,
}

const ENV_INVOCATION = {
  ...INVOCATION,
  program: { package: 'env', version: '1.0.0' },
  location: 'env',
  cwd: 'sub',
  env: { GREETING: 'hello' },
  stdin: new TextEncoder().encode('in\n'),
}

const script = (root, text) => writeFileSync(join(root, 'run.sh'), text, { mode: 0o755 })

const envSetup = root => {
  mkdirSync(join(root, 'sub'))
  copyFileSync('/usr/bin/env', join(root, 'env'))
}

const CASES = [
  {
    name: 'unread-changes',
    invocation: INVOCATION,
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > secret.txt\n/bin/chmod 000 secret.txt\n"),
  },
  {
    name: 'result-in-root',
    invocation: INVOCATION,
    setup: root => script(root, "#!/bin/sh\nprintf 'hi\\n' > out.txt\n/bin/mkdir sub\n"),
    recordAfter: true,
  },
  {
    name: 'files-port',
    invocation: INVOCATION,
    mirrored: true,
    setup: (root, mirror) => {
      writeFileSync(join(mirror, 'out.txt'), 'from the files port')
      script(root, "#!/bin/sh\nprintf 'from the run' > out.txt\n")
    },
  },
  {
    name: 'mtime-granularity',
    invocation: INVOCATION,
    setup: root => {
      writeFileSync(join(root, 'data.txt'), 'a')
      writeFileSync(join(root, 'ref.txt'), 'r')
      utimesSync(join(root, 'data.txt'), 1700000000, 1700000000)
      utimesSync(join(root, 'ref.txt'), 1700000000, 1700000000)
      script(root, "#!/bin/sh\nprintf 'b' > data.txt\n/usr/bin/touch -r ref.txt data.txt\n")
    },
    recordAfter: true,
  },
  {
    name: 'failed-run',
    invocation: INVOCATION,
    setup: root => script(root, "#!/bin/sh\nprintf 'part' > partial.txt\nexit 3\n"),
    recordAfter: true,
  },
  {
    name: 'same-as-memory',
    invocation: INVOCATION,
    setup: root => script(root, "#!/bin/sh\nprintf 'hi'\n"),
  },
  {
    name: 'time-limit',
    invocation: { ...INVOCATION, timeLimitMs: 500 },
    setup: root => script(root, "#!/bin/sh\n( /bin/sleep 1; printf 'late' > late.txt ) &\n/bin/sleep 30\n"),
    settleMs: 2000,
    recordAfter: true,
  },
  {
    name: 'environment',
    invocation: ENV_INVOCATION,
    setup: envSetup,
  },
  {
    name: 'where-and-stdin',
    invocation: { ...ENV_INVOCATION, location: 'where.sh' },
    setup: root => {
      envSetup(root)
      writeFileSync(join(root, 'where.sh'), '#!/bin/sh\npwd\n/bin/cat\n', { mode: 0o755 })
    },
  },
  {
    name: 'only-changed-paths',
    invocation: INVOCATION,
    mirrored: true,
    setup: (root, mirror) => {
      writeFileSync(join(root, 'a{1,2}.txt'), 'old')
      writeFileSync(join(mirror, 'a{1,2}.txt'), 'from the port')
      writeFileSync(join(mirror, 'a1.txt'), 'unread', { mode: 0o000 })
      script(root, "#!/bin/sh\nprintf 'newer' > 'a{1,2}.txt'\n")
    },
  },
  {
    name: 'refuses-overlay-host',
    invocation: INVOCATION,
    host: { os: 'linux', arch: 'x64' },
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > ran.txt\n"),
    recordAfter: true,
  },
  {
    name: 'refuses-location-outside-root',
    invocation: { ...INVOCATION, location: '../outside.sh' },
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > ran.txt\n"),
  },
  {
    name: 'refuses-native-targets-location',
    invocation: {
      ...INVOCATION,
      location: {
        anchor: 'file:///app/node_modules/@ai-swfactory-oss/yamllint/dist/index.js',
        targets: {
          'linux-x64-glibc': '@ai-swfactory-oss/yamllint-linux-x64-glibc/bin/yamllint',
          'darwin-arm64': '@ai-swfactory-oss/yamllint-darwin-arm64/bin/yamllint',
        },
        env: {},
      },
    },
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > ran.txt\n"),
  },
  {
    name: 'refuses-module-entry-location',
    invocation: { ...INVOCATION, location: { anchor: 'file:///x/index.js', module: 'bin' } },
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > ran.txt\n"),
  },
]

const { createNodeProcess } = await import(join(PACKAGE, 'dist', 'node', 'index.js'))
const { executionToJson } = await import(join(PACKAGE, 'dist', 'index.js'))

const freshRoot = () => realpathSync(mkdtempSync(join(tmpdir(), 'process-node-')))

const scrubText = (text, root) => text.replaceAll(root, '<root>')

const scrubBytes = (bytes, root) => new TextEncoder().encode(scrubText(new TextDecoder().decode(bytes), root))

const scrubbed = (outcome, root) => {
  if (outcome.kind === 'not-started') return { ...outcome, message: scrubText(outcome.message, root) }
  return { ...outcome, stdout: scrubBytes(outcome.stdout, root), stderr: scrubBytes(outcome.stderr, root) }
}

const byPath = (left, right) => {
  if (left.path < right.path) return -1
  if (left.path > right.path) return 1
  return 0
}

const walk = (root, prefix) =>
  readdirSync(join(root, prefix)).flatMap(name => {
    const path = prefix === '' ? name : `${prefix}/${name}`
    const full = join(root, path)
    const stats = lstatSync(full)
    if (stats.isSymbolicLink()) return [{ path, kind: 'symlink', target: readlinkSync(full) }]
    if (stats.isDirectory()) return [{ path, kind: 'directory' }, ...walk(root, path)]
    return [{ path, kind: 'file', text: readFileSync(full, 'utf8'), executable: (stats.mode & 0o100) !== 0 }]
  })

const cases = []
for (const { name, invocation, setup, mirrored, settleMs, recordAfter, host } of CASES) {
  const root = freshRoot()
  const mirror = mirrored === true ? freshRoot() : root
  try {
    setup(root, mirror)
    const adapter = createNodeProcess({ root, host: host === undefined ? HOST : host }, { files: createNodeFiles({ root: mirror }) })
    const outcome = await adapter.execute(invocation)
    if (settleMs !== undefined) await new Promise(resolve => setTimeout(resolve, settleMs))
    const execution = executionToJson(scrubbed(outcome, root))
    if (recordAfter === true) cases.push({ name, execution, after: walk(root, '').sort(byPath) })
    else cases.push({ name, execution })
  } finally {
    rmSync(root, { recursive: true, force: true })
    if (mirror !== root) rmSync(mirror, { recursive: true, force: true })
  }
}

mkdirSync(dirname(OUTPUT), { recursive: true })
writeFileSync(OUTPUT, JSON.stringify({ cases }, null, 2) + '\n')
