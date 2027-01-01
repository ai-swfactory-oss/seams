import { type ChildProcess, spawn } from 'node:child_process'

import { fromPromise, fromThrowing, type Result } from '../domain/result'
import type { AttachedEnding, AttachedInput, AttachedOutput, AttachedStdio, AttachFailed, CollectorAnswer, OutputCollector } from '../types'
import { codeOf, codeTextOf } from './walk'

export interface Program {
  readonly kind: 'program'
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  readonly cwd: string
}

interface StartFailed {
  readonly kind: 'start-failed'
  readonly code: string
}

type Ended = AttachedEnding | AttachFailed | StartFailed

type Failed = (failure: AttachFailed) => void

export type ForwardedSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP' | 'SIGQUIT'

const LISTENED: readonly ForwardedSignal[] = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']

const startFailedBy = (caught: unknown): StartFailed => ({ kind: 'start-failed', code: codeTextOf(codeOf(caught)) })

const attachFailedBy = (caught: unknown): AttachFailed => {
  if (caught instanceof Error) return { kind: 'attach-failed', message: caught.message }
  return { kind: 'attach-failed', message: 'the attached run failed with a value that is not an Error' }
}

interface Forwarding {
  readonly start: () => void
  readonly stop: () => void
}

const forwardingTo = (children: readonly ChildProcess[], forwarded: readonly ForwardedSignal[], failed: Failed): Forwarding => {
  const forward = (signal: NodeJS.Signals): void => {
    if (!forwarded.some(listed => listed === signal)) return
    const sent = fromThrowing((): void => {
      for (const child of children) child.kill(signal)
    }, attachFailedBy)
    if (!sent.ok) failed(sent.error)
  }
  return {
    start: () => {
      const listening = fromThrowing((): void => {
        for (const signal of LISTENED) process.on(signal, forward)
      }, attachFailedBy)
      if (!listening.ok) failed(listening.error)
    },
    stop: () => {
      const stopped = fromThrowing((): void => {
        for (const signal of LISTENED) process.off(signal, forward)
      }, attachFailedBy)
      if (!stopped.ok) failed(stopped.error)
    },
  }
}

const stdioOf = (stream: AttachedInput | AttachedOutput): 'inherit' | 'pipe' => (stream.kind === 'shared' ? 'inherit' : 'pipe')

const start = ({ command, args, env, cwd }: Program, stdio: AttachedStdio): Result<ChildProcess, StartFailed> =>
  fromThrowing(
    (): ChildProcess =>
      spawn(command, args, { cwd, env: { ...env }, stdio: [stdioOf(stdio.stdin), stdioOf(stdio.stdout), stdioOf(stdio.stderr)] }),
    startFailedBy,
  )

const endedOf = (code: number | null, signal: string | null): AttachedEnding | AttachFailed => {
  if (signal !== null) return { kind: 'signalled', signal }
  if (code !== null) return { kind: 'exited', exitCode: code }
  return { kind: 'attach-failed', message: 'the program ended with neither an exit code nor a signal' }
}

const endOf = (child: ChildProcess): Promise<Ended> =>
  new Promise(resolve => {
    const listening = fromThrowing((): void => {
      child.on('error', (error: Error) => {
        if (child.pid === undefined) resolve(startFailedBy(error))
      })
      child.on('exit', (code: number | null, signal: string | null) => {
        resolve(endedOf(code, signal))
      })
    }, attachFailedBy)
    if (!listening.ok) resolve(listening.error)
  })

type ProgramStdin = NonNullable<ChildProcess['stdin']>

const takenBy = (stdin: ProgramStdin, chunk: Uint8Array, failed: Failed): Promise<boolean> =>
  new Promise(resolve => {
    const written = fromThrowing((): void => {
      stdin.write(chunk, error => {
        resolve(error === null || error === undefined)
      })
    }, attachFailedBy)
    if (written.ok) return
    failed(written.error)
    resolve(false)
  })

const feed = async (stdin: ProgramStdin, stream: AsyncIterable<Uint8Array>, failed: Failed): Promise<void> => {
  for await (const chunk of stream) {
    const taken = await takenBy(stdin, chunk, failed)
    if (!taken) return
  }
}

const supply = async (child: ChildProcess, stdin: ProgramStdin, stream: AsyncIterable<Uint8Array>, failed: Failed): Promise<void> => {
  const failedWhileRunning = (failure: AttachFailed): void => {
    if (child.exitCode === null && child.signalCode === null) failed(failure)
  }
  const listening = fromThrowing((): void => {
    stdin.on('error', () => undefined)
  }, attachFailedBy)
  if (!listening.ok) failedWhileRunning(listening.error)
  const fed = await fromPromise(feed(stdin, stream, failedWhileRunning), attachFailedBy)
  if (!fed.ok) failedWhileRunning(fed.error)
  const closed = fromThrowing((): void => {
    stdin.end()
  }, attachFailedBy)
  if (!closed.ok) failedWhileRunning(closed.error)
}

const answerOf = async (collector: OutputCollector, chunk: Uint8Array): Promise<CollectorAnswer> => collector.write(chunk)

const passOn = async (chunks: AsyncIterable<Uint8Array>, collector: OutputCollector, failed: Failed): Promise<void> => {
  for await (const chunk of chunks) {
    const answer = await fromPromise(answerOf(collector, chunk), attachFailedBy)
    if (!answer.ok) failed(answer.error)
    if (!answer.ok || answer.value.kind !== 'written') return
  }
}

const collect = async (chunks: AsyncIterable<Uint8Array>, collector: OutputCollector, failed: Failed): Promise<void> => {
  const passed = await fromPromise(passOn(chunks, collector, failed), attachFailedBy)
  if (!passed.ok) failed(passed.error)
}

interface Run {
  readonly children: ChildProcess[]
  readonly outputs: Promise<void>[]
  readonly failed: Failed
}

const run = async (program: Program, stdio: AttachedStdio, { children, outputs, failed }: Run): Promise<Ended> => {
  const started = start(program, stdio)
  if (!started.ok) return started.error
  const { value: child } = started
  children.push(child)
  const end = endOf(child)
  if (child.pid === undefined) return end
  const { stdin, stdout, stderr } = child
  if (stdio.stdout.kind === 'given' && stdout !== null) outputs.push(collect(stdout, stdio.stdout.collector, failed))
  if (stdio.stderr.kind === 'given' && stderr !== null) outputs.push(collect(stderr, stdio.stderr.collector, failed))
  if (stdio.stdin.kind === 'shared' || stdin === null) return end
  return Promise.race([end, supply(child, stdin, stdio.stdin.stream, failed).then(() => end)])
}

export const attachProgram = async (program: Program, stdio: AttachedStdio, forwarded: readonly ForwardedSignal[]): Promise<Ended> => {
  const failures: AttachFailed[] = []
  const children: ChildProcess[] = []
  const outputs: Promise<void>[] = []
  const failed = (failure: AttachFailed): void => {
    failures.push(failure)
  }
  const forwarding = forwardingTo(children, forwarded, failed)
  forwarding.start()
  const ended = failures[0] ?? (await run(program, stdio, { children, outputs, failed }))
  forwarding.stop()
  await Promise.all(outputs)
  return failures[0] ?? ended
}
