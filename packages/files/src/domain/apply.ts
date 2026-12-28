import type { Change, ChangeOutcome } from '../types'

export type StepOutcome = Exclude<ChangeOutcome, { readonly kind: 'skipped' }>

export const APPLIED: StepOutcome = { kind: 'applied' }

const SKIPPED: ChangeOutcome = { kind: 'skipped' }

export const applyInOrder = async (
  changes: readonly Change[],
  step: (change: Change) => Promise<StepOutcome>,
): Promise<readonly ChangeOutcome[]> => {
  const outcomes: ChangeOutcome[] = []
  let failed = false
  for (const change of changes) {
    if (failed) {
      outcomes.push(SKIPPED)
      continue
    }
    const outcome = await step(change)
    failed = outcome.kind === 'failed'
    outcomes.push(outcome)
  }
  return outcomes
}
