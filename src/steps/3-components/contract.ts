import { z } from 'zod';
import { Basis, ComponentKind } from '../../contracts/model.js';

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/**
 * One component as the LLM proposes it, checked per record after normalize.
 * operationIds are plain strings: an unknown one is removed by a rule, it does not reject the record.
 */
export const LlmComponent = z.strictObject({
  name: Text,
  kind: ComponentKind,
  purpose: Text,
  operationIds: z.array(z.string()),
  boundaryRationale: z.string().nullable(),
});
export type LlmComponent = z.infer<typeof LlmComponent>;

/** One responsibility as the LLM proposes it; componentId and requirementIds are plain strings for the same reason. */
export const LlmResponsibility = z.strictObject({
  componentId: z.string(),
  text: Text,
  requirementIds: z.array(z.string()),
  basis: Basis,
});
export type LlmResponsibility = z.infer<typeof LlmResponsibility>;

/** A kept component in the LLM's own terms plus the id code gave it. */
export type KeptComponent = LlmComponent & { id: string };

/** Schema sent to the provider for the components call. Called with a non-empty list. */
export function buildComponentsSchema(operationIds: readonly string[]) {
  return z.strictObject({
    components: z.array(
      z.strictObject({
        name: z.string(),
        kind: ComponentKind,
        purpose: z.string(),
        operationIds: z.array(z.enum(operationIds as [string, ...string[]])),
        boundaryRationale: z.string(),
      }),
    ),
  });
}

/** Schema sent to the provider for the responsibilities call. `unknown` is offered for basis (a responsibility resting on an assumed answer). Both lists must be non-empty. */
export function buildResponsibilitiesSchema(componentIds: readonly string[], requirementIds: readonly string[]) {
  return z.strictObject({
    responsibilities: z.array(
      z.strictObject({
        componentId: z.enum(componentIds as [string, ...string[]]),
        text: z.string(),
        requirementIds: z.array(z.enum(requirementIds as [string, ...string[]])),
        basis: Basis,
      }),
    ),
  });
}
