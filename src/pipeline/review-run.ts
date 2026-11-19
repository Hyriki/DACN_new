import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeArtefact } from '../core/artefacts.js';
import { ReviewLog, type ReviewedPackage, type ReviewRecord } from '../steps/9-review/contract.js';
import { review, type ReviewResult } from '../steps/9-review/step.js';

// Step 9 on a finished run directory. The package under review is what run-case left there:
// model.json (revision, stopped, openIssueIds) and diagram.svg.
// Artefacts: 9-review/reviews.json (the append-only log) and, per submission,
// 9-review/<timestamp>/{input,output,findings}.json, also for a submission that was blocked.

const readJson = (path: string): any => JSON.parse(readFileSync(path, 'utf8'));

/** The drawn package of a run directory, or null when the run has no model yet. */
export function reviewedPackage(runDir: string): ReviewedPackage | null {
  const modelFile = join(runDir, 'model.json');
  if (!existsSync(modelFile)) return null;
  const model = readJson(modelFile);
  return {
    revision: typeof model.revision === 'number' ? model.revision : 0,
    rendered: existsSync(join(runDir, 'diagram.svg')),
    stopped: typeof model.stopped === 'string' ? model.stopped : 'unknown',
    openIssueIds: Array.isArray(model.openIssueIds) ? model.openIssueIds.map(String) : [],
  };
}

export function readReviews(runDir: string): ReviewRecord[] {
  const file = join(runDir, '9-review', 'reviews.json');
  return existsSync(file) ? ReviewLog.parse(readJson(file)).reviews : [];
}

export function reviewRun(runDir: string, request: unknown, now: Date = new Date()): ReviewResult {
  const pkg = reviewedPackage(runDir) ?? { revision: 0, rendered: false, stopped: 'unknown', openIssueIds: [] };
  const earlier = readReviews(runDir);
  const result = review(earlier, request, pkg, now);
  const dir = join(runDir, '9-review', now.toISOString().replace(/[:.]/g, '-'));
  writeArtefact(dir, 'input.json', { request, package: pkg });
  writeArtefact(dir, 'output.json', result.record);
  writeArtefact(dir, 'findings.json', result.findings);
  if (result.ok) writeArtefact(join(runDir, '9-review'), 'reviews.json', { reviews: result.reviews });
  return result;
}
