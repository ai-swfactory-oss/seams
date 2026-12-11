import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PACKAGE = join(HERE, '..')
const OUTPUT = join(PACKAGE, 'tests', 'generated', 'standard-results.json')
const WAIT = 5
const READINGS = 100

// The output is written already in the repository formatter's layout (print width 140), so formatting it changes nothing.
// A numbers-only array is laid out as a fill: as many `item,` pieces per line as fit, the final item without a comma.
const PRINT_WIDTH = 140
const READINGS_INDENT = ' '.repeat(6)
const READINGS_CLOSE_INDENT = ' '.repeat(4)
const READINGS_SLOT = 'readings-slot'

const filledLines = (items, indent, width) => {
  const lines = []
  let line = ''
  items.forEach((item, index) => {
    const piece = index === items.length - 1 ? item : `${item},`
    if (line !== '' && line.length + 1 + piece.length <= width) {
      line = `${line} ${piece}`
      return
    }
    if (line !== '') lines.push(line)
    line = `${indent}${piece}`
  })
  if (line !== '') lines.push(line)
  return lines
}

const { generateClockState } = await import(join(PACKAGE, 'dist', 'generate', 'index.js'))
const { createStandardClock } = await import(join(PACKAGE, 'dist', 'standard', 'index.js'))

const ports = { clock: createStandardClock() }
const before = generateClockState({ ports })
await ports.clock.wait(WAIT)
const after = generateClockState({ ports })

const hostBefore = performance.now()
const readings = Array.from({ length: READINGS }, () => ports.clock.monotonic())
const hostAfter = performance.now()

const document = { wait: { duration: WAIT, before, after }, monotonic: { hostBefore, readings: READINGS_SLOT, hostAfter } }
const readingsBlock = `[\n${filledLines(readings.map(String), READINGS_INDENT, PRINT_WIDTH).join('\n')}\n${READINGS_CLOSE_INDENT}]`
const text = JSON.stringify(document, null, 2).replace(`"${READINGS_SLOT}"`, () => readingsBlock)

mkdirSync(dirname(OUTPUT), { recursive: true })
writeFileSync(OUTPUT, `${text}\n`)
