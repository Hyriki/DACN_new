import { z } from 'zod';
import { QualityKind } from '../../contracts/characteristics.js';

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

// Records as the LLM proposes them, checked per record after normalize. Ids are
// plain strings here: an unknown one is dropped or removed by a rule, it does not
// reject the record.

export const LlmCharacteristic = z.strictObject({
  quality: QualityKind,
  name: Text,
  requirementIds: z.array(z.string()),
  operationIds: z.array(z.string()),
  goal: Text,
  conditions: Text.nullable(),
  architectural: z.boolean(),
  effect: Text,
  verification: Text.nullable(),
  question: Text.nullable(),
});
export type LlmCharacteristic = z.infer<typeof LlmCharacteristic>;

export const LlmProposal = z.strictObject({
  componentId: z.string(),
  operationIds: z.array(z.string()),
  targetComponentId: z.string().nullable(),
  characteristicIds: z.array(z.string()),
  reason: Text,
  benefit: Text,
  tradeoffs: z.array(Text),
  assumptions: z.array(Text),
});
export type LlmProposal = z.infer<typeof LlmProposal>;

const enumOf = (values: readonly string[]) => z.enum(values as [string, ...string[]]);

/**
 * Offered in place of null in an id enum: a nullable enum (`type: [string, null]`
 * with null in the enum) is rejected by some providers (Claude, HTTP 400).
 * normalize.ts turns it back into null.
 */
export const NO_ID = 'none';

/** Schema of the characteristics call. `unknown` is not offered for quality. Both lists must be non-empty. */
export function buildCharacteristicsSchema(requirementIds: readonly string[], operationIds: readonly string[]) {
  return z.strictObject({
    characteristics: z.array(
      z.strictObject({
        quality: QualityKind.exclude(['unknown']),
        name: z.string(),
        requirementIds: z.array(enumOf(requirementIds)),
        operationIds: z.array(enumOf(operationIds)),
        goal: z.string(),
        conditions: z.string().nullable(),
        architectural: z.boolean(),
        effect: z.string(),
        verification: z.string().nullable(),
        question: z.string().nullable(),
      }),
    ),
  });
}

/** Schema of the proposals call. Only architectural characteristics are offered. All lists must be non-empty. */
export function buildProposalsSchema(componentIds: readonly string[], operationIds: readonly string[], characteristicIds: readonly string[]) {
  return z.strictObject({
    proposals: z.array(
      z.strictObject({
        componentId: enumOf(componentIds),
        operationIds: z.array(enumOf(operationIds)),
        targetComponentId: enumOf([...componentIds, NO_ID]),
        characteristicIds: z.array(enumOf(characteristicIds)),
        reason: z.string(),
        benefit: z.string(),
        tradeoffs: z.array(z.string()),
        assumptions: z.array(z.string()),
      }),
    ),
  });
}
