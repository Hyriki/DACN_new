import type { Finding, Severity } from '../../contracts/finding.js';
import { LlmCharacteristic, LlmProposal } from './contract.js';

// Rules of step 6. Per-record rules never block: a bad record is dropped or
// fixed and the rest goes on. Blocking cases: a response without its list, and
// a step 3 output with no component.

export const RULES = {
  /** The record does not fit the contract: the record is dropped. Or the list is not an array: blocking. */
  SCHEMA: 'STEP6-SCHEMA',
  /** quality held a value outside the offered ones; normalize replaced it by 'unknown'. The record stays. */
  UNKNOWN_VALUE: 'STEP6-UNKNOWN-VALUE',
  /** A requirement id that is not in the input. The id is removed. */
  UNKNOWN_REQUIREMENT: 'STEP6-UNKNOWN-REQUIREMENT',
  /** An operation id that is not in the step 2 output. The id is removed. */
  UNKNOWN_OPERATION: 'STEP6-UNKNOWN-OPERATION',
  /** A characteristic with no source requirement left, or a proposal with no architectural characteristic left. Dropped. */
  NO_SOURCE: 'STEP6-NO-SOURCE',
  /** A non-functional requirement or constraint that no kept characteristic cites. */
  REQUIREMENT_NOT_ANALYSED: 'STEP6-REQUIREMENT-NOT-ANALYSED',
  /** A proposal whose component or target is not in the step 3 output. Dropped. */
  UNKNOWN_COMPONENT: 'STEP6-UNKNOWN-COMPONENT',
  /** A proposal moving operations to the component they are already in. Dropped. */
  SELF_TARGET: 'STEP6-SELF-TARGET',
  /** A characteristic id that is not a kept architectural characteristic. The id is removed. */
  UNKNOWN_CHARACTERISTIC: 'STEP6-UNKNOWN-CHARACTERISTIC',
  /** A proposal listing an operation its component does not hold. The id is removed. */
  OPERATION_NOT_IN_COMPONENT: 'STEP6-OPERATION-NOT-IN-COMPONENT',
  /** A proposal with no operation left to move. Dropped. */
  NO_OPERATION: 'STEP6-NO-OPERATION',
  /** A proposal moving every operation of its component, so nothing stays. The record stays. */
  MOVES_ALL: 'STEP6-MOVES-ALL',
  /** A proposal none of whose characteristics names a moving operation. The record stays. */
  UNRELATED_SOURCE: 'STEP6-UNRELATED-SOURCE',
  /** The step 3 output has no component, so no call is made. Blocking. */
  EMPTY_INPUT: 'STEP6-EMPTY-INPUT',
} as const;

type RuleId = (typeof RULES)[keyof typeof RULES];

const SEVERITY: Record<RuleId, Severity> = {
  [RULES.SCHEMA]: 'warning',
  [RULES.UNKNOWN_VALUE]: 'warning',
  [RULES.UNKNOWN_REQUIREMENT]: 'warning',
  [RULES.UNKNOWN_OPERATION]: 'warning',
  [RULES.NO_SOURCE]: 'warning',
  [RULES.REQUIREMENT_NOT_ANALYSED]: 'warning',
  [RULES.UNKNOWN_COMPONENT]: 'warning',
  [RULES.SELF_TARGET]: 'warning',
  [RULES.UNKNOWN_CHARACTERISTIC]: 'warning',
  [RULES.OPERATION_NOT_IN_COMPONENT]: 'warning',
  [RULES.NO_OPERATION]: 'warning',
  [RULES.MOVES_ALL]: 'warning',
  [RULES.UNRELATED_SOURCE]: 'warning',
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

export type ListName = 'characteristics' | 'proposals';

export function notAList(list: ListName): StepFinding {
  return { ...finding(RULES.SCHEMA, `/${list}`, null, `Field '/${list}' must be an array of records, so no record of it was read.`), severity: 'blocking' };
}

export function emptyInput(): StepFinding {
  return finding(RULES.EMPTY_INPUT, '', null, 'The step 3 output lists no component, so there is no boundary to analyse.');
}

export function requirementNotAnalysed(id: string): StepFinding {
  return finding(RULES.REQUIREMENT_NOT_ANALYSED, '/characteristics', null, `Field 'requirementIds' of no kept characteristic lists ${id}, so that requirement is not analysed.`);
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

/** Keeps the ids found in `known`; one finding per removed id. */
function keepKnown(ids: readonly string[], known: ReadonlySet<string>, at: string, field: string, what: string, ruleId: RuleId, own: Own): string[] {
  const out: string[] = [];
  ids.forEach((id, j) => {
    if (known.has(id)) out.push(id);
    else own(ruleId, `${at}/${field}/${j}`, `Field '${field}' holds ${id}, which is not ${what}, so the id was removed.`);
  });
  return out;
}

export interface CharacteristicContext {
  requirementIds: ReadonlySet<string>;
  operationIds: ReadonlySet<string>;
}

export function checkCharacteristics(records: readonly unknown[], context: CharacteristicContext): { kept: Checked<LlmCharacteristic>[]; findings: StepFinding[] } {
  const kept: Checked<LlmCharacteristic>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/characteristics/${index}`;
    const { record: plain, replaced } = splitMark(raw);
    const parsed = LlmCharacteristic.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `The record at '${at}' does not fit the contract: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const record = parsed.data;
    // Findings about the record wait until it is known to be kept.
    const pending: StepFinding[] = [];
    const own: Own = (ruleId, path, message) => pending.push(finding(ruleId, path, at, message));
    const requirementIds = keepKnown(record.requirementIds, context.requirementIds, at, 'requirementIds', 'a requirement of the input', RULES.UNKNOWN_REQUIREMENT, own);
    if (requirementIds.length === 0) {
      findings.push(...pending.map((f) => ({ ...f, record: null })));
      findings.push(finding(RULES.NO_SOURCE, `${at}/requirementIds`, null, "Field 'requirementIds' is empty, so the characteristic has no source and the record was dropped."));
      return;
    }
    const operationIds = keepKnown(record.operationIds, context.operationIds, at, 'operationIds', 'an operation of the step 2 output', RULES.UNKNOWN_OPERATION, own);
    if (replaced.quality !== undefined) own(RULES.UNKNOWN_VALUE, `${at}/quality`, `Field 'quality' held ${replaced.quality}, which is not one of the offered values, so it was replaced by unknown.`);
    findings.push(...pending);
    kept.push({ index, record: { ...record, requirementIds, operationIds } });
  });

  return { kept, findings };
}

export interface ProposalContext {
  /** Operations of each component. */
  operationsOf: ReadonlyMap<string, readonly string[]>;
  /** Kept architectural characteristic ids with their operations. */
  characteristics: ReadonlyMap<string, readonly string[]>;
}

export function checkProposals(records: readonly unknown[], context: ProposalContext): { kept: Checked<LlmProposal>[]; findings: StepFinding[] } {
  const kept: Checked<LlmProposal>[] = [];
  const findings: StepFinding[] = [];
  const characteristicIds = new Set(context.characteristics.keys());

  records.forEach((raw, index) => {
    const at = `/proposals/${index}`;
    const { record: plain } = splitMark(raw);
    const parsed = LlmProposal.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `The record at '${at}' does not fit the contract: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const record = parsed.data;
    const drop = (ruleId: RuleId, path: string, message: string) => findings.push(finding(ruleId, path, null, message));
    const holds = context.operationsOf.get(record.componentId);
    if (holds === undefined) {
      drop(RULES.UNKNOWN_COMPONENT, `${at}/componentId`, `Field 'componentId' holds ${record.componentId}, which is not a component of the step 3 output, so the record was dropped.`);
      return;
    }
    if (record.targetComponentId !== null && !context.operationsOf.has(record.targetComponentId)) {
      drop(RULES.UNKNOWN_COMPONENT, `${at}/targetComponentId`, `Field 'targetComponentId' holds ${record.targetComponentId}, which is not a component of the step 3 output, so the record was dropped.`);
      return;
    }
    if (record.targetComponentId === record.componentId) {
      drop(RULES.SELF_TARGET, `${at}/targetComponentId`, `Fields 'componentId' and 'targetComponentId' both hold ${record.componentId}, so the record was dropped.`);
      return;
    }

    const pending: StepFinding[] = [];
    const own: Own = (ruleId, path, message) => pending.push(finding(ruleId, path, at, message));
    const dropWith = (ruleId: RuleId, path: string, message: string) => {
      findings.push(...pending.map((f) => ({ ...f, record: null })));
      drop(ruleId, path, message);
    };
    const operationIds = keepKnown(record.operationIds, new Set(holds), at, 'operationIds', `an operation of component ${record.componentId}`, RULES.OPERATION_NOT_IN_COMPONENT, own);
    const characteristics = keepKnown(record.characteristicIds, characteristicIds, at, 'characteristicIds', 'a kept architectural characteristic', RULES.UNKNOWN_CHARACTERISTIC, own);
    if (operationIds.length === 0) {
      dropWith(RULES.NO_OPERATION, `${at}/operationIds`, `Field 'operationIds' holds no operation of component ${record.componentId}, so there is nothing to move and the record was dropped.`);
      return;
    }
    if (characteristics.length === 0) {
      dropWith(RULES.NO_SOURCE, `${at}/characteristicIds`, "Field 'characteristicIds' holds no kept architectural characteristic, so the proposal has no source and the record was dropped.");
      return;
    }
    if (operationIds.length === holds.length) {
      own(RULES.MOVES_ALL, `${at}/operationIds`, `Field 'operationIds' lists every operation of component ${record.componentId}, so no operation stays.`);
    }
    if (!characteristics.some((id) => context.characteristics.get(id)!.some((op) => operationIds.includes(op)))) {
      own(RULES.UNRELATED_SOURCE, `${at}/characteristicIds`, "Field 'characteristicIds' lists no characteristic that names one of the moving operations.");
    }
    findings.push(...pending);
    kept.push({ index, record: { ...record, operationIds, characteristicIds: characteristics } });
  });

  return { kept, findings };
}
