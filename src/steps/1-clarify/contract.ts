import { z } from 'zod';
import { ClarificationKind, NeededBy } from '../../contracts/clarification.js';

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/** What the LLM may choose from. `unknown` is not offered; normalize maps any other value to it. */
export const LlmKind = ClarificationKind.exclude(['unknown']);
export const LlmNeededBy = NeededBy.exclude(['unknown']);
/** How many options a question for the Solution Architect carries. */
export const OPTION_COUNT = 3;
/** Position of the recommended option, counted from 1 as the LLM reads the list; "none" when nothing is asked. */
export const LlmRecommended = z.enum(['1', '2', '3', 'none']);

/**
 * One issue as the LLM proposes it, checked per record after normalize.
 * requirementIds are plain strings here: an id outside the input is handled by
 * STEP1-UNKNOWN-REQ (drop the id), not by rejecting the record.
 */
export const LlmIssue = z.strictObject({
  kind: ClarificationKind,
  requirementIds: z.array(z.string()),
  summary: Text,
  affects: Text,
  question: Text.nullable(),
  /** Possible answers to `question`; step 1 asks the LLM for exactly three. */
  options: z.array(Text),
  /** Index into `options` (0-based; the LLM answers "1".."3" or "none", normalize converts). */
  recommended: z.number().int().min(0).nullable(),
  neededBy: NeededBy,
});
export type LlmIssue = z.infer<typeof LlmIssue>;

/**
 * Schema sent to the provider for one call. `requirementIds` is an enum of the
 * ids of this input. Every field is required; "no value" is null.
 */
export function buildLlmSchema(requirementIds: readonly string[]) {
  return z.strictObject({
    issues: z.array(
      z.strictObject({
        kind: LlmKind,
        requirementIds: z.array(z.enum(requirementIds as [string, ...string[]])),
        summary: z.string(),
        affects: z.string(),
        question: z.string().nullable(),
        options: z.array(z.string()),
        recommended: LlmRecommended,
        neededBy: LlmNeededBy,
      }),
    ),
  });
}
