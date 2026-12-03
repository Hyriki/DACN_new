import type { ComponentModel } from '../contracts/model.js';
import type { RestructuredModel } from '../contracts/restructure.js';

/**
 * The component model step 8 draws, taken from the model steps 3-7 build: keeps
 * the fields of contracts/model.ts and drops the step-local links (operationIds,
 * workflowIds) and the revision, which the render contract does not accept.
 */
export function toComponentModel(model: RestructuredModel): ComponentModel {
  return {
    components: model.components.map(({ id, name, kind, purpose, responsibilities, boundaryRationale }) => ({ id, name, kind, purpose, responsibilities, boundaryRationale })),
    relationships: model.relationships.map(({ id, from, to, capability, sourceRequirementIds, basis, mode, rationale }) => ({ id, from, to, capability, sourceRequirementIds, basis, mode, rationale })),
  };
}
