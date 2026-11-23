import type { Finding, Severity } from '../../contracts/finding.js';
import { LlmComponent, LlmResponsibility } from './contract.js';
import { fold } from './normalize.js';

// Rules of step 3. Most per-record issues do not block: a bad record is dropped
// or fixed and the rest goes on. Blocking cases also include operation
// assignments that do not form an exact partition of the analysis operations.

export const RULES = {
  /** The record does not fit the contract: the record is dropped. Or `components` / `responsibilities` is not an array: blocking. */
  SCHEMA: 'STEP3-SCHEMA',
  /** kind or basis held a value outside its list; normalize replaced it by 'component' / 'unknown'. The record stays. */
  UNKNOWN_VALUE: 'STEP3-UNKNOWN-VALUE',
  /** A component names an operation id that is not in the analysis. The id is removed, the record stays. */
  UNKNOWN_OPERATION: 'STEP3-UNKNOWN-OPERATION',
  /** An operation already listed by an earlier kept component. Kept in both for diagnosis, but blocks the step. */
  SHARED_OPERATION: 'STEP3-SHARED-OPERATION',
  /** Same name as an earlier kept component. The later one is dropped. */
  DUPLICATE_COMPONENT: 'STEP3-DUPLICATE-COMPONENT',
  /** A kept component without a boundary rationale. The record stays. */
  NO_RATIONALE: 'STEP3-NO-RATIONALE',
  /** A kept component with no operation id left. The record stays. */
  NO_OPERATION: 'STEP3-NO-OPERATION',
  /** An operation of the analysis that no kept component lists. Blocks the step. */
  UNASSIGNED_OPERATION: 'STEP3-UNASSIGNED-OPERATION',
  /** The components call was usable but no component is kept. Blocking: nothing to build on. */
  EMPTY_RESULT: 'STEP3-EMPTY-RESULT',
  /** The analysis has no operation, so no call is made. Blocking. */
  EMPTY_INPUT: 'STEP3-EMPTY-INPUT',
  /** A responsibility whose componentId is not a kept component. The record is dropped. */
  UNKNOWN_COMPONENT: 'STEP3-UNKNOWN-COMPONENT',
  /** A requirement id that is not in the input. The id is removed, the record stays. */
  UNKNOWN_REQ: 'STEP3-UNKNOWN-REQ',
  /** An explicit responsibility with no requirement id (after removals). The record stays. */
  NO_SOURCE: 'STEP3-NO-SOURCE',
  /** Same component and text as an earlier kept responsibility. The later one is dropped. */
  DUPLICATE_RESPONSIBILITY: 'STEP3-DUPLICATE-RESPONSIBILITY',
  /** A kept component with no kept responsibility. The record stays. */
  NO_RESPONSIBILITY: 'STEP3-NO-RESPONSIBILITY',
} as const;

type RuleId = (typeof RULES)[keyof typeof RULES];

const SEVERITY: Record<RuleId, Severity> = {
  [RULES.SCHEMA]: 'warning',
  [RULES.UNKNOWN_VALUE]: 'warning',
  [RULES.UNKNOWN_OPERATION]: 'warning',
  [RULES.SHARED_OPERATION]: 'blocking',
  [RULES.DUPLICATE_COMPONENT]: 'info',
  [RULES.NO_RATIONALE]: 'warning',
  [RULES.NO_OPERATION]: 'info',
  [RULES.UNASSIGNED_OPERATION]: 'blocking',
  [RULES.EMPTY_RESULT]: 'blocking',
  [RULES.EMPTY_INPUT]: 'blocking',
  [RULES.UNKNOWN_COMPONENT]: 'warning',
  [RULES.UNKNOWN_REQ]: 'warning',
  [RULES.NO_SOURCE]: 'warning',
  [RULES.DUPLICATE_RESPONSIBILITY]: 'info',
  [RULES.NO_RESPONSIBILITY]: 'warning',
};

/** A finding of this step; `record` is the JSON pointer of the kept record it belongs to (null for list and set level). */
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

export function notAList(list: 'components' | 'responsibilities'): StepFinding {
  return { ...finding(RULES.SCHEMA, `/${list}`, null, `Field '/${list}' must be an array of records, so no ${list === 'components' ? 'component' : 'responsibility'} was read.`), severity: 'blocking' };
}

export function emptyInput(): StepFinding {
  return finding(RULES.EMPTY_INPUT, '', null, 'The analysis lists no operation, so there is nothing to group into components.');
}

export function emptyResult(): StepFinding {
  return finding(RULES.EMPTY_RESULT, '/components', null, "Field '/components' holds no usable component, so there is nothing to build on.");
}

export function unassignedOperation(operationId: string): StepFinding {
  return finding(RULES.UNASSIGNED_OPERATION, '/components', null, `Field 'operationIds' of no kept component lists operation ${operationId}.`);
}

export function noResponsibility(index: number): StepFinding {
  return finding(RULES.NO_RESPONSIBILITY, `/components/${index}`, `/components/${index}`, `The component at '/components/${index}' has no kept responsibility.`);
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

export interface ComponentContext {
  operationIds: ReadonlySet<string>;
}

/** Checks normalized component records one by one. Returns the survivors (possibly fixed) and one finding per violation. */
export function checkComponents(records: readonly unknown[], context: ComponentContext): { kept: Checked<LlmComponent>[]; findings: StepFinding[] } {
  const keptNames = new Set<string>();
  const listed = new Set<string>();
  const kept: Checked<LlmComponent>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/components/${index}`;
    const { record: plain, replaced } = splitMark(raw);
    const parsed = LlmComponent.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `Component at '${at}' does not fit the contract and was dropped: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const name = fold(parsed.data.name);
    if (keptNames.has(name)) {
      findings.push(finding(RULES.DUPLICATE_COMPONENT, at, null, `Field 'name' of the component at '${at}' repeats the name of an earlier component, so the record was dropped.`));
      return;
    }
    const own: StepFinding[] = [];
    const record: LlmComponent = { ...parsed.data };
    const listedNow: string[] = [];
    record.operationIds = parsed.data.operationIds.filter((id, i) => {
      if (!context.operationIds.has(id)) {
        own.push(finding(RULES.UNKNOWN_OPERATION, `${at}/operationIds/${i}`, at, `Field 'operationIds' names ${JSON.stringify(id)}, which is not an operation of the analysis, so the id was removed.`));
        return false;
      }
      if (listed.has(id)) {
        own.push(finding(RULES.SHARED_OPERATION, `${at}/operationIds/${i}`, at, `Field 'operationIds' lists operation ${id}, which an earlier component already lists.`));
      }
      listedNow.push(id);
      return true;
    });
    if (replaced.kind !== undefined) own.push(finding(RULES.UNKNOWN_VALUE, `${at}/kind`, at, `Field 'kind' held ${JSON.stringify(replaced.kind)}, which is outside its list, so it was set to "component".`));
    if (record.boundaryRationale === null) own.push(finding(RULES.NO_RATIONALE, `${at}/boundaryRationale`, at, "Field 'boundaryRationale' is empty, so the component has no stated boundary."));
    if (record.operationIds.length === 0) own.push(finding(RULES.NO_OPERATION, `${at}/operationIds`, at, "Field 'operationIds' is empty, so the component groups no operation."));

    keptNames.add(name);
    for (const id of listedNow) listed.add(id);
    findings.push(...own);
    kept.push({ index, record });
  });

  return { kept, findings };
}

export interface ResponsibilityContext {
  componentIds: ReadonlySet<string>;
  requirementIds: ReadonlySet<string>;
}

/** Checks normalized responsibility records one by one. */
export function checkResponsibilities(records: readonly unknown[], context: ResponsibilityContext): { kept: Checked<LlmResponsibility>[]; findings: StepFinding[] } {
  const keys = new Set<string>();
  const kept: Checked<LlmResponsibility>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/responsibilities/${index}`;
    const { record: plain, replaced } = splitMark(raw);
    const parsed = LlmResponsibility.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `Responsibility at '${at}' does not fit the contract and was dropped: ${reasons(parsed.error.issues)}.`));
      return;
    }
    if (!context.componentIds.has(parsed.data.componentId)) {
      findings.push(finding(RULES.UNKNOWN_COMPONENT, `${at}/componentId`, null, `Field 'componentId' names ${JSON.stringify(parsed.data.componentId)}, which is not a kept component, so the record was dropped.`));
      return;
    }
    const key = `${parsed.data.componentId}\u0000${fold(parsed.data.text)}`;
    if (keys.has(key)) {
      findings.push(finding(RULES.DUPLICATE_RESPONSIBILITY, at, null, `Field 'text' of the responsibility at '${at}' repeats an earlier responsibility of the same component, so the record was dropped.`));
      return;
    }
    const own: StepFinding[] = [];
    const record: LlmResponsibility = { ...parsed.data };
    record.requirementIds = parsed.data.requirementIds.filter((id, i) => {
      if (context.requirementIds.has(id)) return true;
      own.push(finding(RULES.UNKNOWN_REQ, `${at}/requirementIds/${i}`, at, `Field 'requirementIds' names ${JSON.stringify(id)}, which is not a requirement of the input, so the id was removed.`));
      return false;
    });
    if (replaced.basis !== undefined) own.push(finding(RULES.UNKNOWN_VALUE, `${at}/basis`, at, `Field 'basis' held ${JSON.stringify(replaced.basis)}, which is outside its list, so it was set to "unknown".`));
    if (record.requirementIds.length === 0 && record.basis === 'explicit') {
      own.push(finding(RULES.NO_SOURCE, `${at}/requirementIds`, at, "Field 'requirementIds' is empty although 'basis' is \"explicit\", so the responsibility has no source requirement."));
    }

    keys.add(key);
    findings.push(...own);
    kept.push({ index, record });
  });

  return { kept, findings };
}
