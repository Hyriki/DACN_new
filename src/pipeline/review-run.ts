import type { Artefact, RunHandle } from '../store/run-store.js';
import { ReviewLog, type ReviewedPackage, type ReviewRecord } from '../steps/9-review/contract.js';
import { review, type ReviewResult } from '../steps/9-review/step.js';

// Step 9 on a finished run. The package under review is what run-case stored for it:
// model.json (revision, stopped, openIssueIds) and diagram.svg.
// Artefacts: 9-review/reviews.json (the append-only log) and, per submission,
// 9-review/<timestamp>[-n]/{input,output,findings}.json, also for a submission that was blocked.

/** The drawn package of a run, or null when the run has no model yet. */
export async function reviewedPackage(run: RunHandle): Promise<ReviewedPackage | null> {
  const model = await run.json('model.json');
  if (!model) return null;
  return {
    revision: typeof model.revision === 'number' ? model.revision : 0,
    rendered: await run.has('diagram.svg'),
    stopped: typeof model.stopped === 'string' ? model.stopped : 'unknown',
    openIssueIds: Array.isArray(model.openIssueIds) ? model.openIssueIds.map(String) : [],
  };
}

export async function readReviews(run: RunHandle): Promise<ReviewRecord[]> {
  const log = await run.json('9-review/reviews.json');
  return log ? ReviewLog.parse(log).reviews : [];
}

export async function reviewRun(run: RunHandle, request: unknown, now: Date = new Date()): Promise<ReviewResult> {
  const pkg = (await reviewedPackage(run)) ?? { revision: 0, rendered: false, stopped: 'unknown', openIssueIds: [] };
  const earlier = await readReviews(run);
  const result = review(earlier, request, pkg, now);
  // Two submissions in one millisecond (the server serializes them per run) each keep their own directory.
  const stamp = `9-review/${now.toISOString().replace(/[:.]/g, '-')}`;
  let dir = stamp;
  for (let n = 2; await run.has(`${dir}/input.json`); n += 1) dir = `${stamp}-${n}`;
  const artefacts: Artefact[] = [
    { path: `${dir}/input.json`, kind: 'json', value: { request, package: pkg } },
    { path: `${dir}/output.json`, kind: 'json', value: result.record ?? null },
    { path: `${dir}/findings.json`, kind: 'json', value: result.findings },
  ];
  // The submission and the log it extends are stored together, or not at all.
  if (result.ok) artefacts.push({ path: '9-review/reviews.json', kind: 'json', value: { reviews: result.reviews } });
  await run.write(artefacts);
  return result;
}
