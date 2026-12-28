import { setTimeout } from 'node:timers'

import { fromThrowing, ok, type Result } from '../domain/result'
import { exitCodeOf } from '../exit-code'
import type { AttachedEnding, EndFailed } from '../types'

const ENDING_SIGNALS: readonly NodeJS.Signals[] = [
  'SIGABRT',
  'SIGALRM',
  'SIGBUS',
  'SIGFPE',
  'SIGHUP',
  'SIGILL',
  'SIGINT',
  'SIGIO',
  'SIGKILL',
  'SIGPIPE',
  'SIGPROF',
  'SIGPWR',
  'SIGQUIT',
  'SIGSEGV',
  'SIGSTKFLT',
  'SIGSYS',
  'SIGTERM',
  'SIGTRAP',
  'SIGUSR1',
  'SIGUSR2',
  'SIGVTALRM',
  'SIGXCPU',
  'SIGXFSZ',
]

const SIGNAL_WAIT_MS = 1000

const endFailed = (message: string): EndFailed => ({ kind: 'end-failed', message })

const endFailedBy = (caught: unknown): EndFailed => {
  if (caught instanceof Error) return endFailed(caught.message)
  return endFailed('ending this process failed with a value that is not an Error')
}

const flushed = (stream: NodeJS.WritableStream): Promise<Result<void, EndFailed>> =>
  new Promise(resolve => {
    const written = fromThrowing((): void => {
      stream.on('error', () => {
        resolve(ok(undefined))
      })
      stream.write('', () => {
        resolve(ok(undefined))
      })
    }, endFailedBy)
    if (!written.ok) resolve(written)
  })

const endWithCode = (value: number): EndFailed => {
  const code = exitCodeOf(value)
  if (!code.ok) return endFailed(`${value.toString(10)} is not an exit code`)
  const exited = fromThrowing((): void => {
    process.exit(code.value)
  }, endFailedBy)
  return exited.ok ? endFailed(`this process still runs after the exit code ${value.toString(10)}`) : exited.error
}

const endBySignal = (name: string): Promise<EndFailed> => {
  const signal = ENDING_SIGNALS.find(known => known === name)
  if (signal === undefined) return Promise.resolve(endFailed(`the signal ${name} ends no process`))
  return new Promise(resolve => {
    const sent = fromThrowing((): void => {
      if (signal !== 'SIGKILL') {
        process.on(signal, () => undefined)
        process.removeAllListeners(signal)
      }
      process.kill(process.pid, signal)
      setTimeout(() => {
        resolve(endFailed(`this process still runs after the signal ${signal}`))
      }, SIGNAL_WAIT_MS)
    }, endFailedBy)
    if (!sent.ok) resolve(sent.error)
  })
}

export const endOwnProcessAs = async (ending: AttachedEnding): Promise<EndFailed> => {
  const [stdout, stderr] = await Promise.all([flushed(process.stdout), flushed(process.stderr)])
  if (!stdout.ok) return stdout.error
  if (!stderr.ok) return stderr.error
  switch (ending.kind) {
    case 'exited':
      return endWithCode(ending.exitCode)
    case 'signalled':
      return endBySignal(ending.signal)
  }
}
