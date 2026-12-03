import type { ComponentKind } from '../../contracts/model.js';
import type { Finding, Severity } from '../../contracts/finding.js';
import { cycles } from '../../core/graph.js';
import { LlmConcern, LlmRelationship, LlmScenario } from './contract.js';

// Rules of step 5. Per-record rules never block: a bad record is dropped or
// fixed and the rest goes on. Blocking cases: a response without its list, and
// an input with no component or no operation.

export const RULES = {
  /** The record does not fit the contract: the record is dropped. Or the list is not an array: blocking. */
  SCHEMA: 'STEP5-SCHEMA',
  /** basis, mode, kind or status held a value outside the offered ones; normalize replaced it by 'unknown'. The record stays. */
  UNKNOWN_VALUE: 'STEP5-UNKNOWN-VALUE',
  /** A component id that is not in the step 3 output. A relationship is dropped; in a list the id is removed. */
  UNKNOWN_COMPONENT: 'STEP5-UNKNOWN-COMPONENT',
  /** A relationship from a component to itself. Dropped. */
  SELF_DEPENDENCY: 'STEP5-SELF-DEPENDENCY',
  /** A second relationship with the same from and to. The later one is dropped. */
  DUPLICATE_PAIR: 'STEP5-DUPLICATE-PAIR',
  /** An operation id that is not in the step 2 output. The id is removed. */
  UNKNOWN_OPERATION: 'STEP5-UNKNOWN-OPERATION',
  /** A requirement id that is not in the input. The id is removed. */
  UNKNOWN_REQUIREMENT: 'STEP5-UNKNOWN-REQUIREMENT',
  /** An explicit relationship with no source requirement left. The record stays. */
  NO_SOURCE: 'STEP5-NO-SOURCE',
  /** A workflow id that is not in the step 2 output. Set to null, the record stays. */
  UNKNOWN_WORKFLOW: 'STEP5-UNKNOWN-WORKFLOW',
  /** A source key that is not a requirement or criterion of the input. The key is removed. */
  UNKNOWN_SOURCE: 'STEP5-UNKNOWN-SOURCE',
  /** A scenario with no component left. The record stays. */
  NO_COMPONENT: 'STEP5-NO-COMPONENT',
  /** A partial or not_covered scenario without an uncovered text. The record stays. */
  NO_GAP_TEXT: 'STEP5-NO-GAP-TEXT',
  /** A covered scenario with an uncovered text. The text is cleared. */
  GAP_ON_COVERED: 'STEP5-GAP-ON-COVERED',
  /** A responsibility id that is not in the step 3 output. The id is removed. */
  UNKNOWN_RESPONSIBILITY: 'STEP5-UNKNOWN-RESPONSIBILITY',
  /** A workflow of step 2 that no kept scenario walks through. */
  WORKFLOW_NOT_WALKED: 'STEP5-WORKFLOW-NOT-WALKED',
  /** A kept relationship that no kept scenario uses. */
  UNUSED_RELATIONSHIP: 'STEP5-UNUSED-RELATIONSHIP',
  /** Internal components that depend on each other in a circle, directly or through others. Computed by code; the relationships stay. */
  DEPENDENCY_CYCLE: 'STEP5-DEPENDENCY-CYCLE',
  /** A component that depends on, or is depended on by, many of the others. Computed by code; often intended for a shared rule. */
  HUB: 'STEP5-HUB',
  /** The step 3 output has no component or the step 2 output no operation, so no call is made. Blocking. */
  EMPTY_INPUT: 'STEP5-EMPTY-INPUT',
} as const;

type RuleId = (typeof RULES)[keyof typeof RULES];

const SEVERITY: Record<RuleId, Severity> = {
  [RULES.SCHEMA]: 'warning',
  [RULES.UNKNOWN_VALUE]: 'warning',
  [RULES.UNKNOWN_COMPONENT]: 'warning',
  [RULES.SELF_DEPENDENCY]: 'warning',
  [RULES.DUPLICATE_PAIR]: 'info',
  [RULES.UNKNOWN_OPERATION]: 'warning',
  [RULES.UNKNOWN_REQUIREMENT]: 'warning',
  [RULES.NO_SOURCE]: 'warning',
  [RULES.UNKNOWN_WORKFLOW]: 'warning',
  [RULES.UNKNOWN_SOURCE]: 'warning',
  [RULES.NO_COMPONENT]: 'warning',
  [RULES.NO_GAP_TEXT]: 'warning',
  [RULES.GAP_ON_COVERED]: 'info',
  [RULES.UNKNOWN_RESPONSIBILITY]: 'warning',
  [RULES.WORKFLOW_NOT_WALKED]: 'warning',
  [RULES.UNUSED_RELATIONSHIP]: 'info',
  [RULES.DEPENDENCY_CYCLE]: 'warning',
  [RULES.HUB]: 'info',
  [RULES.EMPTY_INPUT]: 'blocking',
};

/** A finding of this step; `record` is the JSON pointer of the kept record it belongs to (null for dropped records and set level). */
export interface StepFinding extends Finding {
  record: string | null;
}

export interface Checked<T> {
  /** Position in the normalized list. */
  index: number;
  record: T;
}

function finding(ruleId: RuleId, path: string, record: string | null, message: string): StepFinding {
  return { ruleId, severity: SEVERITY[ruleId], path, message, record };
}

const reasons = (issues: { path: PropertyKey[]; message: string }[]) => issues.map((i) => `'${['', ...i.path.map(String)].join('/') || '/'}' ${i.message}`).join('; ');

export type ListName = 'relationships' | 'scenarios' | 'concerns';

export function notAList(list: ListName): StepFinding {
  return { ...finding(RULES.SCHEMA, `/${list}`, null, `Field '/${list}' must be an array of records, so no record of it was read.`), severity: 'blocking' };
}

export function emptyInput(what: 'component' | 'operation'): StepFinding {
  return finding(RULES.EMPTY_INPUT, '', null, `The ${what === 'component' ? 'step 3 output lists no component' : 'step 2 output lists no operation'}, so there is no interaction to analyse.`);
}

export function workflowNotWalked(id: string): StepFinding {
  return finding(RULES.WORKFLOW_NOT_WALKED, '/scenarios', null, `Field 'workflowId' of no kept scenario is ${id}, so that workflow is not walked through.`);
}

export function unusedRelationship(index: number, id: string): StepFinding {
  return finding(RULES.UNUSED_RELATIONSHIP, `/relationships/${index}`, `/relationships/${index}`, `Field 'relationshipIds' of no kept scenario lists relationship ${id}.`);
}

/** A hub needs at least this many distinct neighbours, and at least this share of the other internal components. */
const HUB_MIN_NEIGHBOURS = 4;
const HUB_MIN_SHARE = 0.5;

/**
 * Set-level checks on the dependency graph between internal components: an
 * external system is neither part of a cycle nor counted as a neighbour.
 */
export function checkGraph(components: readonly { id: string; kind: ComponentKind }[], relationships: readonly { id: string; from: string; to: string }[]): StepFinding[] {
  const ids = components.filter((c) => c.kind !== 'external_system').map((c) => c.id);
  const internal = new Set(ids);
  const edges = relationships.filter((r) => internal.has(r.from) && internal.has(r.to));

  const findings = cycles(ids, edges).map((group) => {
    const members = new Set(group);
    const through = edges.filter((r) => members.has(r.from) && members.has(r.to)).map((r) => r.id);
    return finding(RULES.DEPENDENCY_CYCLE, '/relationships', null, `Components ${group.join(', ')} depend on each other in a cycle through relationships ${through.join(', ')}.`);
  });

  const isHub = (n: number) => n >= HUB_MIN_NEIGHBOURS && n >= (ids.length - 1) * HUB_MIN_SHARE;
  for (const id of ids) {
    const fanIn = new Set(edges.filter((r) => r.to === id).map((r) => r.from)).size;
    const fanOut = new Set(edges.filter((r) => r.from === id).map((r) => r.to)).size;
    const hub = (message: string) => findings.push({ ...finding(RULES.HUB, '/relationships', null, message), recordId: id });
    if (isHub(fanIn)) hub(`${fanIn} other components depend on ${id}.`);
    if (isHub(fanOut)) hub(`Component ${id} depends on ${fanOut} other components.`);
  }
  return findings;
}

/** Splits the `replaced` mark off a plain object so the strict contract never sees it. */
function splitMark(raw: unknown): { record: unknown; replaced: Record<string, string> } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { record: raw, replaced: {} };
  const { replaced, ...record } = raw as Record<string, unknown>;
  const marks: Record<string, string> = {};
  if (typeof replaced === 'object' && replaced !== null) {
    for (const [key, value] of Object.entries(replaced)) if (typeof value === 'string') marks[key] = value;
  }
  return { record, replaced: marks };
}

type Own = (ruleId: RuleId, path: string, message: string) => void;

/** Keeps the ids of `ids` found in `known`; one finding per removed id. */
function keepKnown(ids: readonly string[], known: ReadonlySet<string>, at: string, field: string, what: string, ruleId: RuleId, own: Own): string[] {
  const out: string[] = [];
  ids.forEach((id, j) => {
    if (known.has(id)) out.push(id);
    else own(ruleId, `${at}/${field}/${j}`, `Field '${field}' holds ${id}, which is not ${what}, so the id was removed.`);
  });
  return out;
}

function replacedValues(replaced: Record<string, string>, at: string, own: Own): void {
  for (const [field, value] of Object.entries(replaced)) {
    own(RULES.UNKNOWN_VALUE, `${at}/${field}`, `Field '${field}' held ${value}, which is not one of the offered values, so it was replaced by unknown.`);
  }
}

/** Parses one normalized record; on failure a SCHEMA finding is added and null returned. */
function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, raw: unknown, at: string, findings: StepFinding[]) {
  const { record, replaced } = splitMark(raw);
  const parsed = schema.safeParse(record);
  if (!parsed.success) {
    findings.push(finding(RULES.SCHEMA, at, null, `The record at '${at}' does not fit the contract: ${reasons(parsed.error.issues)}.`));
    return null;
  }
  return { record: parsed.data, replaced };
}

export interface RelationshipContext {
  componentIds: ReadonlySet<string>;
  operationIds: ReadonlySet<string>;
  requirementIds: ReadonlySet<string>;
}

export function checkRelationships(records: readonly unknown[], context: RelationshipContext): { kept: Checked<LlmRelationship>[]; findings: StepFinding[] } {
  const kept: Checked<LlmRelationship>[] = [];
  const findings: StepFinding[] = [];
  const pairs = new Set<string>();

  records.forEach((raw, index) => {
    const at = `/relationships/${index}`;
    const parsed = parse(LlmRelationship, raw, at, findings);
    if (parsed === null) return;
    const { record, replaced } = parsed;
    const drop = (ruleId: RuleId, path: string, message: string) => findings.push(finding(ruleId, path, null, message));
    const unknownEnd = [
      { field: 'from' as const, id: record.from },
      { field: 'to' as const, id: record.to },
    ].find((end) => !context.componentIds.has(end.id));
    if (unknownEnd !== undefined) {
      drop(RULES.UNKNOWN_COMPONENT, `${at}/${unknownEnd.field}`, `Field '${unknownEnd.field}' holds ${unknownEnd.id}, which is not a component of the step 3 output, so the record was dropped.`);
      return;
    }
    if (record.from === record.to) {
      drop(RULES.SELF_DEPENDENCY, `${at}/to`, `Fields 'from' and 'to' both hold ${record.from}, so the record was dropped.`);
      return;
    }
    const pair = `${record.from}->${record.to}`;
    if (pairs.has(pair)) {
      drop(RULES.DUPLICATE_PAIR, `${at}/to`, `Fields 'from' and 'to' hold ${record.from} and ${record.to}, which an earlier record already links, so the record was dropped.`);
      return;
    }
    pairs.add(pair);

    const own: Own = (ruleId, path, message) => findings.push(finding(ruleId, path, at, message));
    const operationIds = keepKnown(record.operationIds, context.operationIds, at, 'operationIds', 'an operation of the step 2 output', RULES.UNKNOWN_OPERATION, own);
    const requirementIds = keepKnown(record.requirementIds, context.requirementIds, at, 'requirementIds', 'a requirement of the input', RULES.UNKNOWN_REQUIREMENT, own);
    replacedValues(replaced, at, own);
    if (record.basis === 'explicit' && requirementIds.length === 0) {
      own(RULES.NO_SOURCE, `${at}/requirementIds`, "Field 'requirementIds' is empty although basis is explicit.");
    }
    kept.push({ index, record: { ...record, operationIds, requirementIds } });
  });

  return { kept, findings };
}

export interface ScenarioContext {
  workflowIds: ReadonlySet<string>;
  sourceKeys: ReadonlySet<string>;
  componentIds: ReadonlySet<string>;
}

export function checkScenarios(records: readonly unknown[], context: ScenarioContext): { kept: Checked<LlmScenario>[]; findings: StepFinding[] } {
  const kept: Checked<LlmScenario>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/scenarios/${index}`;
    const parsed = parse(LlmScenario, raw, at, findings);
    if (parsed === null) return;
    const { record, replaced } = parsed;
    const own: Own = (ruleId, path, message) => findings.push(finding(ruleId, path, at, message));
    let workflowId = record.workflowId;
    if (workflowId !== null && !context.workflowIds.has(workflowId)) {
      own(RULES.UNKNOWN_WORKFLOW, `${at}/workflowId`, `Field 'workflowId' holds ${workflowId}, which is not a workflow of the step 2 output, so it was set to null.`);
      workflowId = null;
    }
    const sources = keepKnown(record.sources, context.sourceKeys, at, 'sources', 'a requirement or acceptance criterion of the input', RULES.UNKNOWN_SOURCE, own);
    const componentIds = keepKnown(record.componentIds, context.componentIds, at, 'componentIds', 'a component of the step 3 output', RULES.UNKNOWN_COMPONENT, own);
    replacedValues(replaced, at, own);
    if (componentIds.length === 0) own(RULES.NO_COMPONENT, `${at}/componentIds`, "Field 'componentIds' is empty, so no component takes part in the scenario.");
    let uncovered = record.uncovered;
    if ((record.status === 'partial' || record.status === 'not_covered') && uncovered === null) {
      own(RULES.NO_GAP_TEXT, `${at}/uncovered`, `Field 'uncovered' is null although status is ${record.status}.`);
    }
    if (record.status === 'covered' && uncovered !== null) {
      own(RULES.GAP_ON_COVERED, `${at}/uncovered`, "Field 'uncovered' holds a text although status is covered, so it was cleared.");
      uncovered = null;
    }
    kept.push({ index, record: { ...record, workflowId, sources, componentIds, uncovered } });
  });

  return { kept, findings };
}

export interface ConcernContext {
  componentIds: ReadonlySet<string>;
  responsibilityIds: ReadonlySet<string>;
  requirementIds: ReadonlySet<string>;
}

export function checkConcerns(records: readonly unknown[], context: ConcernContext): { kept: Checked<LlmConcern>[]; findings: StepFinding[] } {
  const kept: Checked<LlmConcern>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/concerns/${index}`;
    const parsed = parse(LlmConcern, raw, at, findings);
    if (parsed === null) return;
    const { record, replaced } = parsed;
    const own: Own = (ruleId, path, message) => findings.push(finding(ruleId, path, at, message));
    const componentIds = keepKnown(record.componentIds, context.componentIds, at, 'componentIds', 'a component of the step 3 output', RULES.UNKNOWN_COMPONENT, own);
    const responsibilityIds = keepKnown(record.responsibilityIds, context.responsibilityIds, at, 'responsibilityIds', 'a responsibility of the step 3 output', RULES.UNKNOWN_RESPONSIBILITY, own);
    const requirementIds = keepKnown(record.requirementIds, context.requirementIds, at, 'requirementIds', 'a requirement of the input', RULES.UNKNOWN_REQUIREMENT, own);
    replacedValues(replaced, at, own);
    kept.push({ index, record: { ...record, componentIds, responsibilityIds, requirementIds } });
  });

  return { kept, findings };
}
