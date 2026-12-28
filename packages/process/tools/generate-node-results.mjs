import { spawn } from 'node:child_process'
import {
  accessSync,
  constants,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { createNodeFiles } from '@ai-swfactory-oss/files/node'

const HERE = dirname(fileURLToPath(import.meta.url))
const PACKAGE = join(HERE, '..')
const OUTPUT = join(PACKAGE, 'tests', 'generated', 'node-results.json')

if (process.platform !== 'linux') throw new Error(`the recording needs a Linux host, and this one is ${process.platform}`)
if (process.getuid() === 0) throw new Error('the generator must not run as root: its mode-000 cases would still be readable')
for (const path of ['/usr/bin/env', '/bin/sh', '/bin/cat', '/bin/sleep', '/bin/chmod', '/bin/mkdir', '/usr/bin/touch', '/usr/bin/uname']) {
  try {
    accessSync(path, constants.X_OK)
  } catch {
    throw new Error(`the generator needs ${path}`)
  }
}

const { createNodeAttachProcess, createNodeProcess, createUncapturedNodeProcess, endOwnProcessAs } = await import(
  join(PACKAGE, 'dist', 'node', 'index.js')
)
const { executionToJson, generateAttachedEntries } = await import(join(PACKAGE, 'dist', 'generate', 'index.js'))
const { libcOf } = await import(join(PACKAGE, 'dist', 'index.js'))

const HOST = { os: 'darwin', arch: 'arm64', libc: 'musl' }

const THIS_HOST = { os: process.platform, arch: process.arch, libc: libcOf(process.report.getReport()) }

const THIS_TARGET = `${THIS_HOST.os}-${THIS_HOST.arch}-${THIS_HOST.libc}`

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

  symlinkSync('/usr/bin/env', join(root, 'env'))
}

const storeFolder = (root, name) => join(root, 'node_modules', '.pnpm', `${name}@1.0.0`, 'node_modules')

const storePackage = (root, name, files) => {
  const manifest = { text: JSON.stringify({ name, version: '1.0.0' }), mode: 0o644 }
  for (const [path, { text, mode }] of Object.entries({ 'package.json': manifest, ...files })) {
    const full = join(storeFolder(root, name), name, path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text, { mode })
  }
}

const linkFrom = (folder, root, name) => symlinkSync(relative(folder, join(storeFolder(root, name), name)), join(folder, name))

const pnpmInstall =
  (targetScript, target = 'tool-darwin-arm64') =>
  root => {
    storePackage(root, 'sdk', { 'dist/index.js': { text: '', mode: 0o644 } })
    storePackage(root, target, {
      'bin/tool': { text: targetScript, mode: 0o755 },
      'share/data.txt': { text: 'tool data', mode: 0o644 },
    })
    storePackage(root, 'cli', {
      'dist/bin.js': { text: "process.stdout.write([process.execPath, ...process.argv.slice(2)].join(' '))\n", mode: 0o644 },
    })
    linkFrom(join(root, 'node_modules'), root, 'sdk')
    linkFrom(storeFolder(root, 'sdk'), root, target)
    linkFrom(storeFolder(root, 'sdk'), root, 'cli')
  }

const anchorOf = root => pathToFileURL(join(storeFolder(root, 'sdk'), 'sdk', 'dist', 'index.js')).href

const toolLocation = env => root => ({
  anchor: anchorOf(root),
  targets: { 'linux-x64-glibc': 'tool-linux-x64-glibc/bin/tool', 'darwin-arm64': 'tool-darwin-arm64/bin/tool' },
  env,
})

const PRINT_PATH = '#!/bin/sh\nprintf "darwin-arm64 PATH=[$PATH]"\n'

const PRINT_DATA = '#!/bin/sh\n/bin/cat "$TOOL_DATA"\n'

const PRINT_SYSTEM = '#!/bin/sh\n/usr/bin/uname -s\n'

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
    host: { os: 'linux', arch: 'x64', libc: 'glibc' },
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
  {
    name: 'native-target-under-pnpm',
    invocation: { ...INVOCATION, env: { PATH: '' } },
    locate: toolLocation({}),
    setup: pnpmInstall(PRINT_PATH),
  },
  {
    name: 'native-target-location-env',
    invocation: { ...INVOCATION, env: { PATH: '' } },
    locate: toolLocation({ TOOL_DATA: 'share/data.txt' }),
    setup: pnpmInstall(PRINT_DATA),
  },
  {
    name: 'native-target-env-in-both',
    invocation: { ...INVOCATION, env: { PATH: '', TOOL_DATA: 'caller.txt' } },
    locate: toolLocation({ TOOL_DATA: 'share/data.txt' }),
    setup: root => {
      pnpmInstall(PRINT_DATA)(root)
      writeFileSync(join(root, 'caller.txt'), 'caller data')
    },
  },
  {
    name: 'native-target-without-entry',
    invocation: INVOCATION,
    host: { os: 'darwin', arch: 'x64', libc: 'musl' },
    locate: toolLocation({}),
    setup: pnpmInstall(PRINT_PATH),
  },
  {
    name: 'module-entry',
    invocation: { ...INVOCATION, args: ['--version'] },
    locate: root => ({ anchor: anchorOf(root), module: 'cli/dist/bin.js' }),
    setup: pnpmInstall(PRINT_PATH),
  },
  {
    name: 'uncaptured-run',
    invocation: INVOCATION,
    uncaptured: true,
    setup: root => script(root, "#!/bin/sh\nprintf 'x' > out.txt\nprintf 'out'\nprintf 'err' >&2\nexit 3\n"),
    recordPaths: true,
  },
  {
    name: 'uncaptured-on-linux',
    invocation: INVOCATION,
    uncaptured: true,
    host: THIS_HOST,
    setup: root => script(root, PRINT_SYSTEM),
  },
  {
    name: 'uncaptured-time-limit',
    invocation: { ...INVOCATION, timeLimitMs: 500 },
    uncaptured: true,
    setup: root => script(root, "#!/bin/sh\n( /bin/sleep 1; printf 'late' > late.txt ) &\n/bin/sleep 30\n"),
    settleMs: 2000,
    recordPaths: true,
  },
  {
    name: 'uncaptured-native-target-on-linux',
    invocation: INVOCATION,
    uncaptured: true,
    host: THIS_HOST,
    locate: root => ({
      anchor: anchorOf(root),
      targets: { 'darwin-arm64': 'tool-darwin-arm64/bin/tool', [THIS_TARGET]: 'tool-linux/bin/tool' },
      env: {},
    }),
    setup: pnpmInstall(PRINT_SYSTEM, 'tool-linux'),
  },
]

const freshRoot = () => realpathSync(mkdtempSync(join(tmpdir(), 'process-node-')))

const scrubText = (text, root) => text.replaceAll(root, '<root>').replaceAll(process.execPath, '<node>')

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

const ATTACHED_LIMIT_MS = 20000

const WRITTEN_BEFORE_THE_END = 1000000

const SHARED = { kind: 'shared' }

const attachProcessIn = root => createNodeAttachProcess({ root, host: THIS_HOST })

const shell = text => ({ program: { package: 'sh', version: '1.0.0' }, location: 'sh', args: ['-c', text], cwd: '', env: {} })

const given = write => ({
  kind: 'given',
  collector: {
    write: async chunk => {
      write(new TextDecoder().decode(chunk))
      return { kind: 'written' }
    },
  },
})

const report = value => writeSync(3, `${JSON.stringify(value)}\n`)

const CALLERS = {
  signalled: async root => {
    const stdout = given(text => report({ ready: text }))
    const attached = await attachProcessIn(root).attach(shell("printf 'ready'; exec /bin/sleep 30"), {
      stdin: SHARED,
      stdout,
      stderr: SHARED,
    })
    report(attached)
  },
  ending: async (root, text) => {
    const attached = await attachProcessIn(root).attach(shell(text), { stdin: SHARED, stdout: SHARED, stderr: SHARED })
    process.stdout.write('x'.repeat(WRITTEN_BEFORE_THE_END))
    process.stderr.write('written before the end\n')
    report(attached)
    report(await endOwnProcessAs(attached))
  },
  sharing: async root => {
    const text = 'read -r line; printf "out: $line"; printf "err: $line" >&2'
    report(await attachProcessIn(root).attach(shell(text), { stdin: SHARED, stdout: SHARED, stderr: SHARED }))
  },
}

const runCaller = ({ mode, root, detail, input, signalWhenReady }) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), mode, root, detail], {
      stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
      timeout: ATTACHED_LIMIT_MS,
      killSignal: 'SIGKILL',
    })
    const texts = ['', '', '', '']
    let signalled = false
    for (const index of [1, 2, 3]) {
      child.stdio[index].setEncoding('utf8')
      child.stdio[index].on('data', text => {
        texts[index] += text
        if (index !== 3 || signalWhenReady === undefined || signalled) return
        signalled = true
        child.kill(signalWhenReady)
      })
    }
    child.on('error', reject)
    child.on('close', (exitCode, signal) => {
      const [, stdout, stderr, reported] = texts
      if (signal === 'SIGKILL') {
        reject(new Error(`the caller ${mode} did not end in time: ${reported}${stderr}`))
        return
      }
      const reports = reported
        .split('\n')
        .filter(line => line !== '')
        .map(line => JSON.parse(line))
      resolve({ stdout, stderr, reports, caller: { exitCode, signal } })
    })
    child.stdin.end(input)
  })

const inTime = async (name, run) => {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the case ${name} did not end in time`)), ATTACHED_LIMIT_MS)
  })
  try {
    return await Promise.race([run, limit])
  } finally {
    clearTimeout(timer)
  }
}

const streamingCase = async root => {
  const events = []
  let sawFirstWrite
  const firstWrite = new Promise(resolve => {
    sawFirstWrite = resolve
  })
  const collected = stream =>
    given(text => {
      events.push({ stream, text })
      sawFirstWrite()
    })
  const lineThenOpen = async function* () {
    await firstWrite
    events.push({ stream: 'stdin', text: 'go\n' })
    yield new TextEncoder().encode('go\n')
    await new Promise(() => {})
  }
  const attached = await attachProcessIn(root).attach(shell('printf \'first\'; read -r line; printf "got $line"'), {
    stdin: { kind: 'given', stream: lineThenOpen() },
    stdout: collected('stdout'),
    stderr: collected('stderr'),
  })
  return { events, attached }
}

const ENDINGS = ['exit 3', 'kill -TERM $$', 'kill -PIPE $$']

const ATTACHED_CASES = [
  { name: 'attached-streaming', record: streamingCase },
  {
    name: 'attached-signals',
    record: async root => {
      const runs = []
      for (const sent of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']) {
        const { reports, caller } = await runCaller({ mode: 'signalled', root, detail: '', input: '', signalWhenReady: sent })
        runs.push({ sent, attached: reports.at(-1), caller })
      }
      return { runs }
    },
  },
  {
    name: 'attached-exit-code',
    record: async root => ({
      attached: await attachProcessIn(root).attach(shell('exit 3'), { stdin: SHARED, stdout: SHARED, stderr: SHARED }),
    }),
  },
  {
    name: 'attached-not-started',
    record: async root => {
      const stdio = { stdin: SHARED, stdout: SHARED, stderr: SHARED }
      const outcome = await attachProcessIn(root).attach({ ...shell('exit 3'), location: 'missing' }, stdio)
      return { attached: { ...outcome, message: scrubText(outcome.message, root) } }
    },
  },
  {
    name: 'attached-end-of-the-caller',
    record: async root => {
      const runs = []
      for (const detail of ENDINGS) {
        const { stdout, stderr, reports, caller } = await runCaller({ mode: 'ending', root, detail, input: '' })
        if (reports.length !== 1) throw new Error(`the caller did not end itself: ${JSON.stringify(reports)}`)
        runs.push({ attached: reports[0], caller, stdoutLength: stdout.length, stderr })
      }
      return { runs }
    },
  },
  {
    name: 'attached-shared-streams',
    record: async root => {
      const { stdout, stderr, reports, caller } = await runCaller({ mode: 'sharing', root, detail: '', input: 'from the caller\n' })
      return { attached: reports.at(-1), stdout, stderr, caller }
    },
  },
]

const inShellRoot = async (name, record) => {
  const root = freshRoot()
  try {
    symlinkSync('/bin/sh', join(root, 'sh'))
    return await inTime(name, record(root))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const recordAttachRecorder = async root => {
  const { location, ...invocation } = shell('printf out; printf err >&2; exit 3')
  const generated = await generateAttachedEntries({ runs: [{ invocation, location }] }, { process: attachProcessIn(root) })
  if (generated.kind !== 'entries') throw new Error(`the attach recorder refused the run: ${JSON.stringify(generated)}`)
  return { kind: generated.kind, state: JSON.stringify(generated.state) }
}

const recordAll = async () => {
  const cases = []
  for (const { name, invocation, locate, setup, mirrored, settleMs, recordAfter, recordPaths, host, uncaptured } of CASES) {
    const root = freshRoot()
    const mirror = mirrored === true ? freshRoot() : root
    try {
      setup(root, mirror)
      const data = { root, host: host === undefined ? HOST : host }
      const files = createNodeFiles({ root: mirror })
      const adapter = uncaptured === true ? createUncapturedNodeProcess(data) : createNodeProcess(data, { files })
      const outcome = await adapter.execute(locate === undefined ? invocation : { ...invocation, location: locate(root) })
      if (settleMs !== undefined) await new Promise(resolve => setTimeout(resolve, settleMs))
      const execution = executionToJson(scrubbed(outcome, root))
      if (recordAfter === true) cases.push({ name, execution, after: walk(root, '').sort(byPath) })
      else if (recordPaths === true)
        cases.push({
          name,
          execution,
          paths: walk(root, '')
            .sort(byPath)
            .map(({ path }) => ({ path })),
        })
      else cases.push({ name, execution })
    } finally {
      rmSync(root, { recursive: true, force: true })
      if (mirror !== root) rmSync(mirror, { recursive: true, force: true })
    }
  }
  for (const { name, record } of ATTACHED_CASES) cases.push({ name, ...(await inShellRoot(name, record)) })
  const attachRecorder = await inShellRoot('attach-recorder', recordAttachRecorder)

  mkdirSync(dirname(OUTPUT), { recursive: true })
  writeFileSync(OUTPUT, JSON.stringify({ cases, attachRecorder }, null, 2) + '\n')
}

const [, , asked, askedRoot, askedDetail] = process.argv
if (asked === undefined) await recordAll()
else await CALLERS[asked](askedRoot, askedDetail)
