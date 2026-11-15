import { z } from 'zod';
import type { SystemInput } from '../../contracts/input.js';
import { MappingStatus } from '../../contracts/mapping.js';
import type { SourceRef } from '../../contracts/workflows.js';

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/**
 * One mapping as the LLM proposes it, checked per record after normalize.
 * target and the responsibility ids are plain strings: an unknown one is dropped
 * or removed by a rule, it does not reject the record.
 */
export const LlmMapping = z.strictObject({
  target: z.string(),
  status: MappingStatus,
  primaryResponsibilityIds: z.array(z.string()),
  supportingResponsibilityIds: z.array(z.string()),
  uncovered: Text.nullable(),
});
export type LlmMapping = z.infer<typeof LlmMapping>;

/** The only place the key format is written. */
export function targetKey(requirementId: string, criterionIndex: number | null): string {
  return criterionIndex === null ? requirementId : `${requirementId}#${criterionIndex + 1}`;
}

export interface TargetTable {
  keys: string[];
  refs: Map<string, SourceRef>;
}

/** Keys the LLM may map, generated from the input; a key is turned back into a SourceRef only through `refs`. */
export function buildTargetTable(input: SystemInput): TargetTable {
  const refs = new Map<string, SourceRef>();
  const add = (requirementId: string, criterionIndex: number | null) => {
    const key = targetKey(requirementId, criterionIndex);
    if (!refs.has(key)) refs.set(key, { requirementId, criterionIndex });
  };
  for (const r of [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints]) {
    add(r.id, null);
    r.acceptance_criteria.forEach((_, index) => add(r.id, index));
  }
  return { keys: [...refs.keys()], refs };
}

/** Schema sent to the provider for one batch. `unknown` is not offered for status. Both lists must be non-empty. */
export function buildMappingsSchema(targetKeys: readonly string[], responsibilityIds: readonly string[]) {
  const id = z.enum(responsibilityIds as [string, ...string[]]);
  return z.strictObject({
    mappings: z.array(
      z.strictObject({
        target: z.enum(targetKeys as [string, ...string[]]),
        status: MappingStatus.exclude(['unknown']),
        primaryResponsibilityIds: z.array(id),
        supportingResponsibilityIds: z.array(id),
        uncovered: z.string().nullable(),
      }),
    ),
  });
}
