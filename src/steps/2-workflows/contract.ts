import { z } from 'zod';
import type { SystemInput } from '../../contracts/input.js';
import { Basis } from '../../contracts/model.js';
import { DataPolicy, type SourceRef, SYSTEM_ACTOR } from '../../contracts/workflows.js';

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/**
 * One operation as the LLM proposes it, checked per record after normalize.
 * actors and sources are plain strings: an unknown one is removed by a rule,
 * it does not reject the record.
 */
export const LlmOperation = z.strictObject({
  name: Text,
  actors: z.array(z.string()),
  sources: z.array(z.string()),
  reads: z.array(Text),
  writes: z.array(Text),
  rules: z.array(Text),
  basis: Basis,
});
export type LlmOperation = z.infer<typeof LlmOperation>;

/** One workflow as the LLM proposes it; operationIds and sources are plain strings for the same reason. */
export const LlmWorkflow = z.strictObject({
  name: Text,
  operationIds: z.array(z.string()),
  steps: z.array(z.string()),
  conditions: z.array(z.string()),
  exceptions: z.array(z.string()),
  sources: z.array(z.string()),
});
export type LlmWorkflow = z.infer<typeof LlmWorkflow>;

/** The store policy of one data item as the LLM judges it; the id is a plain string so an unknown one is removed by a rule. */
export const LlmDataPolicy = z.strictObject({
  id: Text,
  policy: DataPolicy,
  reason: z.string(),
});
export type LlmDataPolicy = z.infer<typeof LlmDataPolicy>;

/** A kept operation in the LLM's own terms (source keys, data names, rule texts) plus the id code gave it. */
export type KeptOperation = LlmOperation & { id: string };

/** The only place the key format is written. */
export function sourceKey(requirementId: string, criterionIndex: number | null): string {
  return criterionIndex === null ? requirementId : `${requirementId}#${criterionIndex + 1}`;
}

export interface SourceTable {
  keys: string[];
  refs: Map<string, SourceRef>;
}

/** Keys the LLM may cite, generated from the input; a key is turned back into a SourceRef only through `refs`. */
export function buildSourceTable(input: SystemInput): SourceTable {
  const refs = new Map<string, SourceRef>();
  const add = (requirementId: string, criterionIndex: number | null) => {
    const key = sourceKey(requirementId, criterionIndex);
    if (!refs.has(key)) refs.set(key, { requirementId, criterionIndex });
  };
  for (const r of [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints]) {
    add(r.id, null);
    r.acceptance_criteria.forEach((_, index) => add(r.id, index));
  }
  return { keys: [...refs.keys()], refs };
}

/** The keys of the functional requirements and their criteria: the only sources offered to a functional operations call. */
export function functionalKeys(input: SystemInput, table: SourceTable): string[] {
  const ids = new Set(input.functional_requirements.map((r) => r.id));
  return table.keys.filter((key) => ids.has(table.refs.get(key)!.requirementId));
}

/**
 * Schema sent to the provider for an operations call. `sourceKeys` is what this call may cite:
 * functional keys for a functional batch, every key for the non-functional call. `unknown` is
 * offered for basis: it marks an operation that rests on an assumed answer.
 */
export function buildOperationsSchema(actors: readonly string[], sourceKeys: readonly string[]) {
  return z.strictObject({
    operations: z.array(
      z.strictObject({
        name: z.string(),
        actors: z.array(z.enum([...new Set([...actors, SYSTEM_ACTOR])] as [string, ...string[]])),
        sources: z.array(z.enum(sourceKeys as [string, ...string[]])),
        reads: z.array(z.string()),
        writes: z.array(z.string()),
        rules: z.array(z.string()),
        basis: Basis,
      }),
    ),
  });
}

/** Schema sent to the provider for the workflows call. Both lists must be non-empty. */
export function buildWorkflowsSchema(operationIds: readonly string[], sourceKeys: readonly string[]) {
  return z.strictObject({
    workflows: z.array(
      z.strictObject({
        name: z.string(),
        operationIds: z.array(z.enum(operationIds as [string, ...string[]])),
        steps: z.array(z.string()),
        conditions: z.array(z.string()),
        exceptions: z.array(z.string()),
        sources: z.array(z.enum(sourceKeys as [string, ...string[]])),
      }),
    ),
  });
}

/** Schema sent to the provider for the data-policy call. `dataIds` must be non-empty; `unknown` is offered for policy. */
export function buildDataPolicySchema(dataIds: readonly string[]) {
  return z.strictObject({
    data: z.array(
      z.strictObject({
        id: z.enum(dataIds as [string, ...string[]]),
        policy: DataPolicy,
        reason: z.string(),
      }),
    ),
  });
}
