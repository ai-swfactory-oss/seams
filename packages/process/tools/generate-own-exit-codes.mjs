import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PACKAGE = join(HERE, '..')
const OUTPUT = join(PACKAGE, 'tests', 'generated', 'own-exit-codes.json')

const say = text => process.stdout.write(`${text}\n`)

const mint = async value => {
  const { exitCodeOf } = await import(join(PACKAGE, 'dist', 'index.js'))
  return exitCodeOf(value).exitCode
}

const nodeOwnProcess = async () => {
  const { createNodeOwnProcess } = await import(join(PACKAGE, 'dist', 'node', 'index.js'))
  return createNodeOwnProcess()
}

const CASES = {
  'sets-and-restores': async () => {
    const previous = process.exitCode
    const own = await nodeOwnProcess()
    own.setExitCode(await mint(7))
    say(`set: ${String(process.exitCode)}`)
    process.exitCode = previous
    say(`restored: ${String(process.exitCode === previous)}`)
  },
  'last-code-wins': async () => {
    const own = await nodeOwnProcess()
    own.setExitCode(await mint(7))
    own.setExitCode(await mint(3))
    say(`set: ${String(process.exitCode)}`)
  },
  'ends-nothing': async () => {
    for (const name of ['exit', 'kill', 'abort']) process[name] = () => say(`called: ${name}`)
    const own = await nodeOwnProcess()
    own.setExitCode(await mint(2))
    setTimeout(() => say('later work ran'), 0)
  },
  'memory-leaves-the-host-alone': async () => {
    const { createMemoryOwnProcess } = await import(join(PACKAGE, 'dist', 'memory', 'index.js'))
    const previous = process.exitCode
    createMemoryOwnProcess({ exitCodes: [] }).setExitCode(await mint(7))
    say(`unchanged: ${String(process.exitCode === previous)}`)
  },
}

const runChild = name =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: ['ignore', 'pipe', 'inherit'] })
    let stdout = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
    child.on('error', reject)
    child.on('close', (exitCode, signal) => resolve({ name, stdout, exitCode, signal }))
  })

const [, , asked] = process.argv
if (asked === undefined) {
  const cases = await Promise.all(Object.keys(CASES).map(runChild))
  mkdirSync(dirname(OUTPUT), { recursive: true })
  writeFileSync(OUTPUT, `${JSON.stringify({ cases }, null, 2)}\n`)
} else {
  await CASES[asked]()
}
