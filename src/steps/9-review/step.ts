import type { Finding } from '../../contracts/finding.js';
import { ReviewRequest, type ReviewedPackage, type ReviewRecord } from './contract.js';
import { checkDecision, checkRendered, RULES } from './rules.js';

export interface ReviewResult {
  /** False when nothing was recorded (blocking finding). */
  ok: boolean;
  /** The new record, or null when nothing was recorded. */
  record: ReviewRecord | null;
  /** The whole log after this decision: the earlier records unchanged, plus `record`. */
  reviews: ReviewRecord[];
  findings: Finding[];
}

/**
 * Records one user decision on the drawn revision (report 4.3.6, step 9).
 * Pure: the caller reads and writes `9-review/reviews.json`. Earlier records are never changed.
 */
export function review(earlier: readonly ReviewRecord[], rawRequest: unknown, pkg: ReviewedPackage, now: Date): ReviewResult {
  const unchanged = (findings: Finding[]): ReviewResult => ({ ok: false, record: null, reviews: [...earlier], findings });

  const parsed = ReviewRequest.safeParse(rawRequest);
  if (!parsed.success) {
    return unchanged(parsed.error.issues.map((issue) => ({
      ruleId: RULES.SCHEMA,
      severity: 'blocking' as const,
      path: '/' + issue.path.map(String).join('/'),
      message: `${issue.path.map(String).join('.') || 'request'}: ${issue.message}.`,
    })));
  }
  const request = parsed.data;
  const blocking = checkRendered(request, pkg);
  if (blocking.length > 0) return unchanged(blocking);

  const comment = request.comment.trim();
  const record: ReviewRecord = {
    id: `V${earlier.length + 1}`,
    revision: request.revision,
    decision: request.decision,
    comment: comment === '' ? null : comment,
    reviewedAt: now.toISOString(),
    stopped: pkg.stopped,
    openIssueIds: [...pkg.openIssueIds],
  };
  return { ok: true, record, reviews: [...earlier, record], findings: checkDecision(record, earlier) };
}

/** The decision that currently holds for `revision`: the latest record, or null. */
export function currentDecision(reviews: readonly ReviewRecord[], revision: number): ReviewRecord | null {
  return reviews.filter((r) => r.revision === revision).at(-1) ?? null;
}
