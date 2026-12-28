import { err, ok, type Result } from '@ai-swfactory-oss/fp'

import type { HostFacts } from './domain/capture'

interface NoGlibcVersion {
  readonly kind: 'no-glibc-version'
}

const NO_GLIBC_VERSION: NoGlibcVersion = { kind: 'no-glibc-version' }

const glibcVersionOf = (report: unknown): Result<string, NoGlibcVersion> => {
  if (typeof report !== 'object' || report === null || !('header' in report)) return err(NO_GLIBC_VERSION)
  const { header } = report
  if (typeof header !== 'object' || header === null || !('glibcVersionRuntime' in header)) return err(NO_GLIBC_VERSION)
  const { glibcVersionRuntime } = header
  return typeof glibcVersionRuntime === 'string' ? ok(glibcVersionRuntime) : err(NO_GLIBC_VERSION)
}

export const libcOf = (report: object): HostFacts['libc'] => (glibcVersionOf(report).ok ? 'glibc' : 'musl')
