import { z } from 'zod';

// Clarification issues: what a step found unclear in the BA input, and what
// the BA has already answered. Shape only; ids are assigned by code.

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/** `unknown` is never offered to the LLM; normalize uses it for a value outside the list. */
export const ClarificationKind = z.enum(['business_gap', 'conflict', 'design_alternative', 'unknown']);
export type ClarificationKind = z.infer<typeof ClarificationKind>;

export const NeededBy = z.enum(['component_modelling', 'later', 'unknown']);
export type NeededBy = z.infer<typeof NeededBy>;

export const ClarificationStatus = z.enum(['open', 'answered']);
export type ClarificationStatus = z.infer<typeof ClarificationStatus>;

export const ClarificationRecord = z.strictObject({
  /** Assigned by code: I1, I2, ... in order. */
  id: Text,
  kind: ClarificationKind,
  /** May be empty when the issue is about the system as a whole. */
  requirementIds: z.array(z.string()),
  /** What is unclear, one sentence. */
  summary: Text,
  /** The analysis or design decision that depends on it. */
  affects: Text,
  /** null for design_alternative: recorded, not asked. */
  question: Text.nullable(),
  neededBy: NeededBy,
  /** Step directory name, e.g. '1-clarify'. */
  raisedBy: Text,
  status: ClarificationStatus,
  answer: Text.nullable(),
});
export type ClarificationRecord = z.infer<typeof ClarificationRecord>;

/** One entry of cases/<case>/answers.json: a question the BA has already answered. */
export const AnsweredClarification = z.strictObject({
  question: Text,
  requirementIds: z.array(z.string()),
  answer: Text,
});
export type AnsweredClarification = z.infer<typeof AnsweredClarification>;

/**
 * A question still unanswered when the model is drawn (model.json `openQuestions`),
 * with the records that may change once it is answered. Built by code (pipeline/).
 */
export const OpenQuestion = z.strictObject({
  /** The step 1 issue id (I1, ...), or Q1, ... for a question step 7 raised. */
  id: Text,
  requirementIds: z.array(z.string()),
  question: Text,
  neededBy: NeededBy,
  componentIds: z.array(z.string()),
  responsibilityIds: z.array(z.string()),
  relationshipIds: z.array(z.string()),
});
export type OpenQuestion = z.infer<typeof OpenQuestion>;
