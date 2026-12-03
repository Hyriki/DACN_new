import { z } from 'zod';

// Component model: what steps 3–7 build and step 8 renders.
// Shape only. Reference checks (from/to exist, unique ids) live in
// steps/8-render/rules.ts. Ids are opaque strings; no format is assumed.

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

export const Basis = z.enum(['explicit', 'inferred', 'unknown']);
export type Basis = z.infer<typeof Basis>;

export const ComponentKind = z.enum(['component', 'external_system']);
export type ComponentKind = z.infer<typeof ComponentKind>;

/**
 * How `from` uses `to` (an extension of report Table 4.3, for the style stage):
 * `sync` when `from` waits for `to`'s answer before its operation can finish,
 * `async` when it hands work or a notice to `to` and goes on without waiting,
 * `unknown` when the input does not show whether it waits.
 */
export const RelationshipMode = z.enum(['sync', 'async', 'unknown']);
export type RelationshipMode = z.infer<typeof RelationshipMode>;

export const Responsibility = z.strictObject({
  id: Text,
  text: Text,
  sourceRequirementIds: z.array(z.string()),
  basis: Basis,
});
export type Responsibility = z.infer<typeof Responsibility>;

export const Component = z.strictObject({
  id: Text,
  name: Text,
  kind: ComponentKind,
  purpose: Text,
  /** May be empty. */
  responsibilities: z.array(Responsibility),
  boundaryRationale: z.string().nullable(),
});
export type Component = z.infer<typeof Component>;

export const Relationship = z.strictObject({
  id: Text,
  /** Component id of the dependent side. */
  from: z.string(),
  /** Component id of the side being depended on. */
  to: z.string(),
  capability: Text,
  sourceRequirementIds: z.array(z.string()),
  basis: Basis,
  /** Missing in models stored before the field existed: those read as 'unknown'. */
  mode: RelationshipMode.default('unknown'),
  rationale: z.string().nullable(),
});
export type Relationship = z.infer<typeof Relationship>;

export const ComponentModel = z.strictObject({
  components: z.array(Component),
  relationships: z.array(Relationship),
});
export type ComponentModel = z.infer<typeof ComponentModel>;
