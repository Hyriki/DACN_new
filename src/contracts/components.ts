import { z } from 'zod';
import { Component } from './model.js';

// Output of step 3 (components): the initial logical components with their
// responsibilities and the step 2 operations grouped into each. Shape only.
// Ids are assigned by code; reference checks live in steps/3-components/rules.ts.

export const ComponentCandidate = Component.extend({
  /** Ids of the step 2 operations grouped into the component. May be empty. */
  operationIds: z.array(z.string()),
});
export type ComponentCandidate = z.infer<typeof ComponentCandidate>;

export const ComponentsOutput = z.strictObject({ components: z.array(ComponentCandidate) });
export type ComponentsOutput = z.infer<typeof ComponentsOutput>;
