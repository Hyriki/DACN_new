import { z } from 'zod';

// Structured Solution Architect requirements (report, Chapter 3 / PFR-01).
// Shape only: cross-field checks (unique IDs, metric permutation, constraint
// priority, unique actors) live in steps/0-input/rules.ts.
// Unknown values are explicit `null`; an empty or whitespace-only string is
// never a stand-in for "unknown". Nothing here trims, defaults or transforms.

/** Non-empty and not whitespace-only. */
const Text = z.string().regex(/\S/, { error: 'must not be empty or whitespace-only' });

/** Non-empty, no leading or trailing whitespace. */
const Id = z
  .string()
  .regex(/^\S(?:[\s\S]*\S)?$/, { error: 'must be non-empty with no leading or trailing whitespace' });

const OptionalText = Text.nullable().optional();

export const Priority = z.enum(['must', 'should', 'could']);
export type Priority = z.infer<typeof Priority>;

export const Metric = z.enum([
  'response_time_p95',
  'sustainable_throughput',
  'cpu_utilisation',
  'scaling_gain',
]);
export type Metric = z.infer<typeof Metric>;

export const RequirementDetails = z.strictObject({
  trigger: OptionalText,
  data: OptionalText,
  business_rules: OptionalText,
  exceptions: OptionalText,
});
export type RequirementDetails = z.infer<typeof RequirementDetails>;

const requirementFields = {
  id: Id,
  text: Text,
  /** Ordered; empty means "not supplied", not "satisfied". */
  acceptance_criteria: z.array(Text),
  title: OptionalText,
  group: OptionalText,
  details: RequirementDetails.nullable().optional(),
};

export const Requirement = z.strictObject({
  ...requirementFields,
  /** `null` means the Solution Architect has not given a priority. Never filled in by code. */
  priority: Priority.nullable(),
});
export type Requirement = z.infer<typeof Requirement>;

export const Constraint = z.strictObject({
  ...requirementFields,
  /** Constraints are always mandatory; soft preferences are requirements. */
  priority: z.literal('must'),
});
export type Constraint = z.infer<typeof Constraint>;

export const DesignPreferences = z.strictObject({
  /** Each Metric exactly once, highest priority first. */
  metric_priorities: z.array(Metric),
});
export type DesignPreferences = z.infer<typeof DesignPreferences>;

export const OperatingConditions = z.strictObject({
  critical_scenarios: Text.nullable(),
  expected_load: Text.nullable(),
  peak_load: Text.nullable(),
  data_volume: Text.nullable(),
  growth: Text.nullable(),
  resource_budget: Text.nullable(),
});
export type OperatingConditions = z.infer<typeof OperatingConditions>;

export const ProjectDetails = z.strictObject({
  scope_exclusions: OptionalText,
  external_systems: OptionalText,
  data_context: OptionalText,
});
export type ProjectDetails = z.infer<typeof ProjectDetails>;

export const SystemInput = z.strictObject({
  schema_version: z.literal('1.0.0').optional(),
  title: Text,
  context: Text,
  actors: z.array(Text).min(1),
  functional_requirements: z.array(Requirement).min(1),
  non_functional_requirements: z.array(Requirement),
  constraints: z.array(Constraint),
  design_preferences: DesignPreferences,
  operating_conditions: OperatingConditions,
  project_details: ProjectDetails.nullable().optional(),
});
export type SystemInput = z.infer<typeof SystemInput>;
