import type { Finding, Severity } from '../../contracts/finding.js';
import { SYSTEM_ACTOR } from '../../contracts/workflows.js';
import { LlmOperation, LlmWorkflow } from './contract.js';
import { fold } from './normalize.js';

// Rules of step 2. Per-record rules never block: a bad record is dropped or
// fixed and the rest goes on. Blocking cases: a response without its list, and
// a run that keeps no operation at all.

export const RULES = {
  /** The record does not fit the contract: the record is dropped. Or `operations` / `workflows` is not an array: blocking. */
  SCHEMA: 'STEP2-SCHEMA',
  /** basis held a value outside the list; normalize turned it into 'unknown' (an 'unknown' the LLM chose is not a finding). The record stays. */
  UNKNOWN_VALUE: 'STEP2-UNKNOWN-VALUE',
  /** An actor that is neither an input actor nor 'system'. The actor is removed, the record stays. */
  UNKNOWN_ACTOR: 'STEP2-UNKNOWN-ACTOR',
  /** A source key that was not offered to the call (not generated from the input, or a non-functional key in a functional batch). The source is removed, the record stays. */
  UNKNOWN_SOURCE: 'STEP2-UNKNOWN-SOURCE',
  /** A workflow names an operation id that was not kept. The id is removed, the record stays. */
  UNKNOWN_OPERATION: 'STEP2-UNKNOWN-OPERATION',
  /** An operation with no actor (after removals). The record stays. */
  NO_ACTOR: 'STEP2-NO-ACTOR',
  /** An operation or workflow with no source (after removals). The record stays. */
  NO_SOURCE: 'STEP2-NO-SOURCE',
  /** Same name as an earlier kept operation, also across batches. The later one is dropped. */
  DUPLICATE_OPERATION: 'STEP2-DUPLICATE-OPERATION',
  /** Same name as an earlier kept workflow. The later one is dropped. */
  DUPLICATE_WORKFLOW: 'STEP2-DUPLICATE-WORKFLOW',
  /** A workflow left with no operation id. The record stays. */
  EMPTY_WORKFLOW: 'STEP2-EMPTY-WORKFLOW',
  /** A kept operation that no kept workflow lists. The record stays. */
  ORPHAN_OPERATION: 'STEP2-ORPHAN-OPERATION',
  /** A functional requirement that no kept operation cites, as a whole or through a criterion. */
  UNCOVERED_REQUIREMENT: 'STEP2-UNCOVERED-REQUIREMENT',
  /** Every operations call was usable but no operation is kept. Blocking: nothing to build on. */
  EMPTY_RESULT: 'STEP2-EMPTY-RESULT',
} as const;

type RuleId = (typeof RULES)[keyof typeof RULES];

const SEVERITY: Record<RuleId, Severity> = {
  [RULES.SCHEMA]: 'warning',
  [RULES.UNKNOWN_VALUE]: 'warning',
  [RULES.UNKNOWN_ACTOR]: 'warning',
  [RULES.UNKNOWN_SOURCE]: 'warning',
  [RULES.UNKNOWN_OPERATION]: 'warning',
  [RULES.NO_ACTOR]: 'warning',
  [RULES.NO_SOURCE]: 'warning',
  [RULES.DUPLICATE_OPERATION]: 'info',
  [RULES.DUPLICATE_WORKFLOW]: 'info',
  [RULES.EMPTY_WORKFLOW]: 'warning',
  [RULES.ORPHAN_OPERATION]: 'info',
  [RULES.UNCOVERED_REQUIREMENT]: 'warning',
  [RULES.EMPTY_RESULT]: 'blocking',
};

/** A finding of this step; `record` is the JSON pointer of the record it belongs to (null for list and set level). */
export interface StepFinding extends Finding {
  record: string | null;
}

export interface Checked<T> {
  /** Global position in the normalized list. */
  index: number;
  record: T;
}

function finding(ruleId: RuleId, path: string, record: string | null, message: string): StepFinding {
  return { ruleId, severity: SEVERITY[ruleId], path, message, record };
}

const reasons = (issues: { path: PropertyKey[]; message: string }[]) => issues.map((i) => `'${['', ...i.path.map(String)].join('/') || '/'}' ${i.message}`).join('; ');

export function notAList(list: 'operations' | 'workflows'): StepFinding {
  return { ...finding(RULES.SCHEMA, `/${list}`, null, `Field '/${list}' must be an array of records, so no ${list.slice(0, -1)} was read.`), severity: 'blocking' };
}

export function orphanOperation(index: number): StepFinding {
  return finding(RULES.ORPHAN_OPERATION, `/operations/${index}`, `/operations/${index}`, `Operation at '/operations/${index}' is listed by no workflow.`);
}

export function uncoveredRequirement(requirementId: string): StepFinding {
  return finding(RULES.UNCOVERED_REQUIREMENT, '/operations', null, `Field 'sources' of no kept operation cites functional requirement ${requirementId}, as a whole or through a criterion.`);
}

export function emptyResult(): StepFinding {
  return finding(RULES.EMPTY_RESULT, '/operations', null, "Field '/operations' holds no usable operation, so there is nothing to build on.");
}

/** Splits the `replaced` mark of normalize off a plain object so the strict contract never sees it. */
function splitMark(raw: unknown): { record: unknown; replacedBasis: string | undefined } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { record: raw, replacedBasis: undefined };
  const { replaced, ...record } = raw as Record<string, unknown>;
  const basis = typeof replaced === 'object' && replaced !== null ? (replaced as Record<string, unknown>).basis : undefined;
  return { record, replacedBasis: typeof basis === 'string' ? basis : undefined };
}

export interface OperationContext {
  /** Index of the first record of this call in the global list. */
  offset: number;
  actors: readonly string[];
  /** The source keys offered to this call. */
  sourceKeys: ReadonlySet<string>;
  /** Folded names of operations kept so far; this call adds to it. */
  keptNames: Set<string>;
}

/** Checks normalized operation records one by one. Returns the survivors (possibly fixed) and one finding per violation. */
export function checkOperations(records: readonly unknown[], context: OperationContext): { kept: Checked<LlmOperation>[]; findings: StepFinding[] } {
  const known = new Set([...context.actors, SYSTEM_ACTOR]);
  const kept: Checked<LlmOperation>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, position) => {
    const index = context.offset + position;
    const at = `/operations/${index}`;
    const { record: plain, replacedBasis } = splitMark(raw);
    const parsed = LlmOperation.safeParse(plain);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `Operation at '${at}' does not fit the contract and was dropped: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const name = fold(parsed.data.name);
    if (context.keptNames.has(name)) {
      findings.push(finding(RULES.DUPLICATE_OPERATION, at, null, `Field 'name' of the operation at '${at}' repeats the name of an earlier operation, so the record was dropped.`));
      return;
    }
    const own: StepFinding[] = [];
    const record: LlmOperation = { ...parsed.data };

    record.actors = parsed.data.actors.filter((actor, i) => {
      if (known.has(actor)) return true;
      own.push(finding(RULES.UNKNOWN_ACTOR, `${at}/actors/${i}`, at, `Field 'actors' names ${JSON.stringify(actor)}, which is neither an actor of the input nor "${SYSTEM_ACTOR}", so the actor was removed.`));
      return false;
    });
    record.sources = parsed.data.sources.filter((key, i) => {
      if (context.sourceKeys.has(key)) return true;
      own.push(finding(RULES.UNKNOWN_SOURCE, `${at}/sources/${i}`, at, `Field 'sources' names ${JSON.stringify(key)}, which is not a source key offered to this call, so the source was removed.`));
      return false;
    });
    if (replacedBasis !== undefined) {
      own.push(finding(RULES.UNKNOWN_VALUE, `${at}/basis`, at, `Field 'basis' held ${JSON.stringify(replacedBasis)}, which is outside its list, so it was set to "unknown".`));
    }
    if (record.actors.length === 0) own.push(finding(RULES.NO_ACTOR, `${at}/actors`, at, "Field 'actors' is empty, so the input names no one who performs the operation."));
    if (record.sources.length === 0) own.push(finding(RULES.NO_SOURCE, `${at}/sources`, at, "Field 'sources' is empty, so the operation has no source requirement."));

    context.keptNames.add(name);
    findings.push(...own);
    kept.push({ index, record });
  });

  return { kept, findings };
}

export interface WorkflowContext {
  operationIds: ReadonlySet<string>;
  sourceKeys: ReadonlySet<string>;
}

/** Checks normalized workflow records one by one. */
export function checkWorkflows(records: readonly unknown[], context: WorkflowContext): { kept: Checked<LlmWorkflow>[]; findings: StepFinding[] } {
  const keptNames = new Set<string>();
  const kept: Checked<LlmWorkflow>[] = [];
  const findings: StepFinding[] = [];

  records.forEach((raw, index) => {
    const at = `/workflows/${index}`;
    const parsed = LlmWorkflow.safeParse(raw);
    if (!parsed.success) {
      findings.push(finding(RULES.SCHEMA, at, null, `Workflow at '${at}' does not fit the contract and was dropped: ${reasons(parsed.error.issues)}.`));
      return;
    }
    const name = fold(parsed.data.name);
    if (keptNames.has(name)) {
      findings.push(finding(RULES.DUPLICATE_WORKFLOW, at, null, `Field 'name' of the workflow at '${at}' repeats the name of an earlier workflow, so the record was dropped.`));
      return;
    }
    const own: StepFinding[] = [];
    const record: LlmWorkflow = { ...parsed.data };

    record.operationIds = parsed.data.operationIds.filter((id, i) => {
      if (context.operationIds.has(id)) return true;
      own.push(finding(RULES.UNKNOWN_OPERATION, `${at}/operationIds/${i}`, at, `Field 'operationIds' names ${JSON.stringify(id)}, which is not a kept operation, so the id was removed.`));
      return false;
    });
    record.sources = parsed.data.sources.filter((key, i) => {
      if (context.sourceKeys.has(key)) return true;
      own.push(finding(RULES.UNKNOWN_SOURCE, `${at}/sources/${i}`, at, `Field 'sources' names ${JSON.stringify(key)}, which is not a source key of the input, so the source was removed.`));
      return false;
    });
    if (record.operationIds.length === 0) own.push(finding(RULES.EMPTY_WORKFLOW, `${at}/operationIds`, at, "Field 'operationIds' is empty, so the workflow uses no operation."));
    if (record.sources.length === 0) own.push(finding(RULES.NO_SOURCE, `${at}/sources`, at, "Field 'sources' is empty, so the workflow has no source requirement."));

    keptNames.add(name);
    findings.push(...own);
    kept.push({ index, record });
  });

  return { kept, findings };
}
