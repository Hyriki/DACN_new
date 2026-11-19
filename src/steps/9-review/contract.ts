import { z } from 'zod';

// Step 9 (report 4.3.6): the user accepts or rejects one reviewed package revision.
// v1 scope (CLAUDE.md "Phạm vi v1"): accept/reject the whole revision with a comment;
// conditional acceptance is cut. No LLM: the decision is the user's alone.

export const ReviewDecision = z.enum(['accept', 'reject']);
export type ReviewDecision = z.infer<typeof ReviewDecision>;

/** What the user submits. `comment` may be empty; a reject without one gets a warning. */
export const ReviewRequest = z.strictObject({
  revision: z.number().int().min(0),
  decision: ReviewDecision,
  comment: z.string(),
});
export type ReviewRequest = z.infer<typeof ReviewRequest>;

/** The package the user looked at: the revision step 8 drew, and what the loop left open. */
export const ReviewedPackage = z.strictObject({
  /** The revision drawn in diagram.svg. */
  revision: z.number().int().min(0),
  /** False when step 8 produced no SVG. */
  rendered: z.boolean(),
  /** Why the 5-7 loop stopped (pipeline/refine.ts StopReason). */
  stopped: z.string(),
  openIssueIds: z.array(z.string()),
});
export type ReviewedPackage = z.infer<typeof ReviewedPackage>;

/** One decision. Records are only ever appended; a later record for the same revision supersedes, never replaces. */
export const ReviewRecord = z.strictObject({
  /** Assigned by code: V1, V2, ... in order over the whole run. */
  id: z.string(),
  revision: z.number().int().min(0),
  decision: ReviewDecision,
  /** null when the user left it empty. */
  comment: z.string().nullable(),
  /** ISO 8601. */
  reviewedAt: z.string(),
  /** Copied from the package so the record says what was open when it was decided. */
  stopped: z.string(),
  openIssueIds: z.array(z.string()),
});
export type ReviewRecord = z.infer<typeof ReviewRecord>;

/** `9-review/reviews.json` of a run. */
export const ReviewLog = z.strictObject({ reviews: z.array(ReviewRecord) });
export type ReviewLog = z.infer<typeof ReviewLog>;
