import type { Finding, Severity } from '../../contracts/finding.js';
import type { PatchOp, RejectReason } from '../../contracts/patch.js';
import {
  LlmAddRelationship,
  LlmAddResponsibility,
  LlmDecline,
  LlmDropRelationship,
  LlmMapping,
  LlmMergeResponsibility,
  LlmMove,
  LlmNewComponent,
  LlmUpdateRationale,
  NEW_KEYS,
  type PatchList,
} from './contract.js';

// Rules of step 7. Per-change rules never block: a bad change is dropped and the
// rest is applied. Blocking cases: a response without its lists, and a model
// with no component.

export const RULES = {
  /** The change or mapping does not fit the contract: it is dropped. Or a list is not an array: blocking. */
  SCHEMA: 'STEP7-SCHEMA',
  /** basis, mode or status held a value outside the offered ones; normalize replaced it by 'unknown'. The record stays. */
  UNKNOWN_VALUE: 'STEP7-UNKNOWN-VALUE',
  /** A component that is neither in the model nor added by this answer. The change is dropped. */
  UNKNOWN_COMPONENT: 'STEP7-UNKNOWN-COMPONENT',
  /** An operation that is not in the step 2 output. The change is dropped. */
  UNKNOWN_OPERATION: 'STEP7-UNKNOWN-OPERATION',
  /** A responsibility that is not in the model. The change is dropped; in a mapping the id is removed. */
  UNKNOWN_RESPONSIBILITY: 'STEP7-UNKNOWN-RESPONSIBILITY',
  /** A moved id that is neither an operation of the step 2 output nor a responsibility of the model. The change is dropped. */
  UNKNOWN_MOVED: 'STEP7-UNKNOWN-MOVED',
  /** A dependency that is not in the model. The change is dropped. */
  UNKNOWN_RELATIONSHIP: 'STEP7-UNKNOWN-RELATIONSHIP',
  /** A requirement id that is not in the input. The id is removed. */
  UNKNOWN_REQUIREMENT: 'STEP7-UNKNOWN-REQUIREMENT',
  /** An issue id that is not an open issue. The id is removed; a decline of it is dropped. */
  UNKNOWN_ISSUE: 'STEP7-UNKNOWN-ISSUE',
  /** A new-component key outside the offered ones, or given twice. The later component is dropped. */
  DUPLICATE_KEY: 'STEP7-DUPLICATE-KEY',
  /** A change that answers no issue. It is applied. */
  NO_ISSUE: 'STEP7-NO-ISSUE',
  /** An explicit responsibility or relationship with no source requirement left. It is applied. */
  NO_SOURCE: 'STEP7-NO-SOURCE',
  /** A change the model as it stood could not take (already there, not empty, self or duplicate dependency, merge into itself). Nothing changed. */
  REJECTED: 'STEP7-REJECTED',
  /** A component added by this pass that ends with no operation and no responsibility. */
  EMPTY_COMPONENT: 'STEP7-EMPTY-COMPONENT',
  /** An issue no applied change answers and no decline covers. It stays open for review. */
  OPEN_ISSUE: 'STEP7-OPEN-ISSUE',
  /** A remapped target that was not asked. The record is dropped. */
  UNKNOWN_TARGET: 'STEP7-UNKNOWN-TARGET',
  /** A target remapped twice. The later record is dropped. */
  DUPLICATE_TARGET: 'STEP7-DUPLICATE-TARGET',
  /** A responsibility listed as both primary and supporting. Removed from supporting. */
  ROLE_CONFLICT: 'STEP7-ROLE-CONFLICT',
  /** partial or not_covered without an uncovered text. The record stays. */
  NO_GAP_TEXT: 'STEP7-NO-GAP-TEXT',
  /** covered with an uncovered text. The text is cleared. */
  GAP_ON_COVERED: 'STEP7-GAP-ON-COVERED',
  /** An asked target the remap did not return. Its earlier mapping is kept. */
  NOT_REMAPPED: 'STEP7-NOT-REMAPPED',
  /** The model has no component, so no call is made. Blocking. */
  EMPTY_INPUT: 'STEP7-EMPTY-INPUT',
} as const;

type RuleId = (typeof RULES)[keyof typeof RULES];

const SEVERITY: Record<RuleId, Severity> = {
  [RULES.SCHEMA]: 'warning',
  [RULES.UNKNOWN_VALUE]: 'warning',
  [RULES.UNKNOWN_COMPONENT]: 'warning',
  [RULES.UNKNOWN_OPERATION]: 'warning',
  [RULES.UNKNOWN_RESPONSIBILITY]: 'warning',
  [RULES.UNKNOWN_MOVED]: 'warning',
  [RULES.UNKNOWN_RELATIONSHIP]: 'warning',
  [RULES.UNKNOWN_REQUIREMENT]: 'warning',
  [RULES.UNKNOWN_ISSUE]: 'warning',
  [RULES.DUPLICATE_KEY]: 'warning',
  [RULES.NO_ISSUE]: 'warning',
  [RULES.NO_SOURCE]: 'warning',
  [RULES.REJECTED]: 'warning',
  [RULES.EMPTY_COMPONENT]: 'warning',
  [RULES.OPEN_ISSUE]: 'warning',
  [RULES.UNKNOWN_TARGET]: 'warning',
  [RULES.DUPLICATE_TARGET]: 'info',
  [RULES.ROLE_CONFLICT]: 'info',
  [RULES.NO_GAP_TEXT]: 'warning',
  [RULES.GAP_ON_COVERED]: 'info',
  [RULES.NOT_REMAPPED]: 'info',
  [RULES.EMPTY_INPUT]: 'blocking',
};

/** A finding of this step; `record` is the JSON pointer of the change or mapping it belongs to, when that one is kept. */
export interface StepFinding extends Finding {
  record: string | null;
}

function finding(ruleId: RuleId, path: string, record: string | null, message: string): StepFinding {
  return { ruleId, severity: SEVERITY[ruleId], path, message, record };
}

const reasons = (issues: { path: PropertyKey[]; message: string }[]) => issues.map((i) => `'${['', ...i.path.map(String)].join('/') || '/'}' ${i.message}`).join('; ');

export function notAList(list: string): StepFinding {
  return { ...finding(RULES.SCHEMA, `/${list}`, null, `Field '/${list}' must be an array of records, so no record of it was read.`), severity: 'blocking' };
}

export function emptyInput(): StepFinding {
  return finding(RULES.EMPTY_INPUT, '', null, 'The model lists no component, so there is nothing to restructure.');
}

const REJECTION: Record<RejectReason, string> = {
  unknown_component: 'names a component that is no longer in the model',
  unknown_operation: 'names an operation that is not in the model',
  unknown_responsibility: 'names a responsibility that is no longer in the model',
  duplicate_id: 'adds a component whose id is already taken',
  already_there: 'moves something to the component that already holds it',
  not_empty: 'removes a component that still holds operations or responsibilities',
  self_dependency: 'adds a dependency of a component on itself',
  duplicate_pair: 'adds a dependency between two components that are already linked in that direction',
  same_responsibility: 'merges a responsibility into itself',
  unknown_relationship: 'drops a dependency that is no longer in the model',
};

export function rejected(at: string, reason: RejectReason): StepFinding {
  return finding(RULES.REJECTED, at, at, `The change at '${at}' ${REJECTION[reason]}, so it was not applied.`);
}

export function emptyComponent(at: string, id: string): StepFinding {
  return finding(RULES.EMPTY_COMPONENT, at, at, `Fields 'operationIds' and 'responsibilities' of new component ${id} are empty after the pass.`);
}

export function openIssue(id: string): StepFinding {
  return finding(RULES.OPEN_ISSUE, '/declined', null, `Field 'issueIds' of no applied change lists ${id}, and no decline does, so the issue stays open.`);
}

export function notRemapped(key: string): StepFinding {
  return finding(RULES.NOT_REMAPPED, '/mappings', null, `Field 'target' of no kept mapping is ${key}, so its earlier mapping was kept.`);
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

function keepKnown(ids: readonly string[], known: ReadonlySet<string>, at: string, field: string, what: string, ruleId: RuleId, own: Own): string[] {
  const out: string[] = [];
  ids.forEach((id, j) => {
    if (known.has(id)) out.push(id);
    else own(ruleId, `${at}/${field}/${j}`, `Field '${field}' holds ${id}, which is not ${what}, so the id was removed.`);
  });
  return out;
}

export interface PatchContext {
  componentIds: ReadonlySet<string>;
  operationIds: ReadonlySet<string>;
  responsibilityIds: ReadonlySet<string>;
  relationshipIds: ReadonlySet<string>;
  requirementIds: ReadonlySet<string>;
  issueIds: ReadonlySet<string>;
  /** First number free for a new component id: C<n>. */
  nextComponent: number;
}

/** A change ready to apply: the op (null for a decline), where it came from, and what it answers. */
export interface PlannedChange {
  at: string;
  list: PatchList;
  op: PatchOp | null;
  issueIds: string[];
  reason: string;
  /** For a decline: the issue declined. */
  declined: string | null;
  /** For a decline that needs the Solution Architect: the question; null otherwise. */
  question: string | null;
}

const SCHEMAS = {
  newComponents: LlmNewComponent,
  moves: LlmMove,
  mergeResponsibilities: LlmMergeResponsibility,
  addResponsibilities: LlmAddResponsibility,
  updateRationales: LlmUpdateRationale,
  addRelationships: LlmAddRelationship,
  dropRelationships: LlmDropRelationship,
  declined: LlmDecline,
} as const;

/**
 * Checks the changes of every list, in the order they are applied, and turns
 * the good ones into patch ops. New-component keys become C<n> ids here.
 */
export function checkPatch(lists: Record<PatchList, unknown[]>, context: PatchContext): { planned: PlannedChange[]; findings: StepFinding[]; newIds: Map<string, string> } {
  const planned: PlannedChange[] = [];
  const findings: StepFinding[] = [];
  const newIds = new Map<string, string>();
  let nextComponent = context.nextComponent;

  for (const list of Object.keys(SCHEMAS) as PatchList[]) {
    (lists[list] ?? []).forEach((raw, index) => {
      const at = `/${list}/${index}`;
      const { record: plain, replaced } = splitMark(raw);
      const parsed = (SCHEMAS[list] as { safeParse: (v: unknown) => { success: boolean; data?: any; error?: any } }).safeParse(plain);
      if (!parsed.success) {
        findings.push(finding(RULES.SCHEMA, at, null, `The record at '${at}' does not fit the contract: ${reasons(parsed.error.issues)}.`));
        return;
      }
      const r = parsed.data;
      const pending: StepFinding[] = [];
      const own: Own = (ruleId, path, message) => pending.push(finding(ruleId, path, at, message));
      const drop = (ruleId: RuleId, field: string, message: string) => {
        findings.push(...pending.map((f) => ({ ...f, record: null })), finding(ruleId, `${at}/${field}`, null, message));
      };
      /** An existing component id, or the id given to a key declared earlier in this answer. */
      const resolve = (value: string) => (context.componentIds.has(value) ? value : (newIds.get(value) ?? null));
      const component = (field: string): string | null => {
        const id = resolve(r[field]);
        if (id === null) drop(RULES.UNKNOWN_COMPONENT, field, `Field '${field}' holds ${r[field]}, which is neither a component of the model nor added by this answer, so the change was dropped.`);
        return id;
      };

      if (list === 'declined') {
        if (!context.issueIds.has(r.issueId)) return drop(RULES.UNKNOWN_ISSUE, 'issueId', `Field 'issueId' holds ${r.issueId}, which is not an open issue, so the decline was dropped.`);
        planned.push({ at, list, op: null, issueIds: [r.issueId], reason: r.reason, declined: r.issueId, question: r.question.trim() === '' ? null : r.question.trim() });
        return;
      }

      const issueIds = keepKnown(r.issueIds, context.issueIds, at, 'issueIds', 'an open issue', RULES.UNKNOWN_ISSUE, own);
      let requirementIds: string[] = [];
      if ('requirementIds' in r) {
        requirementIds = keepKnown(r.requirementIds, context.requirementIds, at, 'requirementIds', 'a requirement of the input', RULES.UNKNOWN_REQUIREMENT, own);
        if (r.basis === 'explicit' && requirementIds.length === 0) own(RULES.NO_SOURCE, `${at}/requirementIds`, "Field 'requirementIds' is empty although basis is explicit.");
      }
      for (const field of ['basis', 'mode'] as const) {
        if (replaced[field] !== undefined) own(RULES.UNKNOWN_VALUE, `${at}/${field}`, `Field '${field}' held ${replaced[field]}, which is not one of the offered values, so it was replaced by unknown.`);
      }
      if (issueIds.length === 0) own(RULES.NO_ISSUE, `${at}/issueIds`, "Field 'issueIds' is empty, so the change answers no open issue.");

      let op: PatchOp;
      switch (list) {
        case 'newComponents': {
          if (!(NEW_KEYS as readonly string[]).includes(r.key) || newIds.has(r.key)) {
            return drop(RULES.DUPLICATE_KEY, 'key', `Field 'key' holds ${r.key}, which is not a free new-component key, so the component was dropped.`);
          }
          const id = `C${nextComponent++}`;
          newIds.set(r.key, id);
          op = { op: 'add_component', id, name: r.name, kind: r.kind, purpose: r.purpose, boundaryRationale: r.boundaryRationale };
          break;
        }
        case 'moves': {
          const isOperation = context.operationIds.has(r.id);
          if (!isOperation && !context.responsibilityIds.has(r.id)) {
            return drop(RULES.UNKNOWN_MOVED, 'id', `Field 'id' holds ${r.id}, which is neither an operation of the step 2 output nor a responsibility of the model, so the change was dropped.`);
          }
          const to = component('toComponentId');
          if (to === null) return;
          op = isOperation ? { op: 'move_operation', operationId: r.id, to } : { op: 'move_responsibility', responsibilityId: r.id, to };
          break;
        }
        case 'mergeResponsibilities': {
          for (const field of ['responsibilityId', 'intoResponsibilityId'] as const) {
            if (!context.responsibilityIds.has(r[field])) {
              return drop(RULES.UNKNOWN_RESPONSIBILITY, field, `Field '${field}' holds ${r[field]}, which is not a responsibility of the model, so the change was dropped.`);
            }
          }
          op = { op: 'merge_responsibility', responsibilityId: r.responsibilityId, into: r.intoResponsibilityId };
          break;
        }
        case 'addResponsibilities': {
          const owner = component('componentId');
          if (owner === null) return;
          op = { op: 'add_responsibility', componentId: owner, text: r.text, sourceRequirementIds: requirementIds, basis: r.basis };
          break;
        }
        case 'updateRationales': {
          const target = component('componentId');
          if (target === null) return;
          op = { op: 'update_rationale', componentId: target, boundaryRationale: r.boundaryRationale };
          break;
        }
        case 'addRelationships': {
          const from = component('from');
          if (from === null) return;
          const to = component('to');
          if (to === null) return;
          op = { op: 'add_relationship', from, to, capability: r.capability, sourceRequirementIds: requirementIds, basis: r.basis, mode: r.mode, rationale: r.rationale };
          break;
        }
        case 'dropRelationships': {
          if (!context.relationshipIds.has(r.relationshipId)) {
            return drop(RULES.UNKNOWN_RELATIONSHIP, 'relationshipId', `Field 'relationshipId' holds ${r.relationshipId}, which is not a dependency of the model, so the change was dropped.`);
          }
          op = { op: 'drop_relationship', relationshipId: r.relationshipId };
          break;
        }
      }
      findings.push(...pending);
      planned.push({ at, list, op, issueIds, reason: list === 'addRelationships' ? r.rationale : r.reason, declined: null, question: null });
    });
  }

  return { planned, findings, newIds };
}

export interface RemapContext {
  /** Targets asked in this call. */
  targetKeys: ReadonlySet<string>;
  responsibilityIds: ReadonlySet<string>;
}

export function checkRemap(records: readonly unknown[], context: RemapContext): { kept: { index: number; record: LlmMapping }[]; findings: StepFinding[] } {
  const kept: { index: number; record: LlmMapping }[] = [];
  const findings: StepFinding[] = [];
  const seen = new Set<string>();

  records.forEach((raw, index) => {
    const at = `/mappings/${index}`;
    const { record: plain, replaced } = splitMark(raw);
    const parsed = LlmMapping.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `The record at '${at}' does not fit the contract: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const record = parsed.data;
    if (!context.targetKeys.has(record.target)) {
      findings.push(finding(RULES.UNKNOWN_TARGET, `${at}/target`, null, `Field 'target' holds ${record.target}, which was not asked, so the record was dropped.`));
      return;
    }
    if (seen.has(record.target)) {
      findings.push(finding(RULES.DUPLICATE_TARGET, `${at}/target`, null, `Field 'target' holds ${record.target}, which an earlier record already maps, so the record was dropped.`));
      return;
    }
    seen.add(record.target);
    const own: Own = (ruleId, path, message) => findings.push(finding(ruleId, path, at, message));
    const primary = keepKnown(record.primaryResponsibilityIds, context.responsibilityIds, at, 'primaryResponsibilityIds', 'a responsibility of the model', RULES.UNKNOWN_RESPONSIBILITY, own);
    const supporting: string[] = [];
    record.supportingResponsibilityIds.forEach((id, j) => {
      const path = `${at}/supportingResponsibilityIds/${j}`;
      if (!context.responsibilityIds.has(id)) own(RULES.UNKNOWN_RESPONSIBILITY, path, `Field 'supportingResponsibilityIds' holds ${id}, which is not a responsibility of the model, so the id was removed.`);
      else if (record.primaryResponsibilityIds.includes(id)) own(RULES.ROLE_CONFLICT, path, `Field 'supportingResponsibilityIds' holds ${id}, which is also primary, so it was removed from supporting.`);
      else supporting.push(id);
    });
    if (replaced.status !== undefined) own(RULES.UNKNOWN_VALUE, `${at}/status`, `Field 'status' held ${replaced.status}, which is not one of the offered values, so it was replaced by unknown.`);
    let uncovered = record.uncovered;
    if ((record.status === 'partial' || record.status === 'not_covered') && uncovered === null) own(RULES.NO_GAP_TEXT, `${at}/uncovered`, `Field 'uncovered' is null although status is ${record.status}.`);
    if (record.status === 'covered' && uncovered !== null) {
      own(RULES.GAP_ON_COVERED, `${at}/uncovered`, "Field 'uncovered' holds a text although status is covered, so it was cleared.");
      uncovered = null;
    }
    kept.push({ index, record: { ...record, primaryResponsibilityIds: primary, supportingResponsibilityIds: supporting, uncovered } });
  });

  return { kept, findings };
}
