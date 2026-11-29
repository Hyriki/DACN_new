import type { Row, RunDetail } from '../api/types';
import { stepMeta, STEPS, type StepKey } from './steps';

// What a run's summary rows say about each step: which ran, on which revisions, how it ended,
// and which one a running job is on.

/** The summary row of a step: `5-interactions@rev1` for loop steps. */
export const rowOf = (detail: RunDetail, key: StepKey, rev?: number): Row | undefined =>
  detail.summary?.rows.find((r) => r.step === (rev === undefined ? key : `${key}@rev${rev}`));

/** Revisions a loop step ran on, from the summary rows (`5-interactions@rev0`, ...). */
export const revisionsOf = (detail: RunDetail, key: StepKey): number[] =>
  (detail.summary?.rows ?? [])
    .map((r) => new RegExp(`^${key}@rev(\\d+)$`).exec(r.step))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));

export type StepStatus = 'done' | 'failed' | 'running' | 'waiting' | 'idle';

/** The step the running job is on: the first step after the last summary row. */
export function nextStep(detail: RunDetail): StepKey | null {
  const rows = detail.summary?.rows ?? [];
  const last = rows.at(-1)?.step.split('@')[0];
  if (!last) return '0-input';
  if (last === '5-interactions') return '6-characteristics';
  if (last === '6-characteristics') return '7-restructure';
  if (last === '7-restructure') return '5-interactions';
  // After step 0 the clarify phase runs step 1; the build phase reuses it and goes to step 2.
  if (last === '0-input' && rows.some((r) => r.step === '1-clarify')) return '2-workflows';
  const i = STEPS.findIndex((s) => s.key === last);
  return STEPS[i + 1]?.key ?? null;
}

export function statusOf(detail: RunDetail, key: StepKey): StepStatus {
  const meta = stepMeta(key)!;
  if (key === '9-review') {
    if (detail.reviews.some((r) => r.revision === detail.package?.revision)) return 'done';
    return detail.package?.rendered ? 'waiting' : 'idle';
  }
  const rows = meta.loop ? revisionsOf(detail, key).map((rev) => rowOf(detail, key, rev)!) : [rowOf(detail, key)].filter((r): r is Row => r !== undefined);
  if (rows.some((r) => !r.ok)) return 'failed';
  if (detail.state === 'running' && nextStep(detail) === key) return 'running';
  if (rows.length > 0) return key === '1-clarify' && detail.state === 'awaiting_answers' ? 'waiting' : 'done';
  return 'idle';
}

export const STOP_LABEL: Record<string, string> = {
  no_issues: 'no issues left',
  settled: 'every issue settled',
  no_progress: 'step 7 changed nothing more',
  limit: '2 restructure passes used',
  blocked: 'blocking finding',
};

export const totals = (detail: RunDetail) =>
  (detail.summary?.rows ?? []).reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
