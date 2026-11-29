import type { ClarificationRecord, OpenQuestion } from '../src/contracts/clarification.js';
import type { ComponentCandidate } from '../src/contracts/components.js';
import type { Finding } from '../src/contracts/finding.js';
import type { CoverageSummary } from '../src/contracts/mapping.js';
import type { Component, Relationship } from '../src/contracts/model.js';
import type { WorkflowAnalysis } from '../src/contracts/workflows.js';

// Pure metrics over the stored artefacts of runs (eval/stability.ts loads them, no LLM, no database here).
// Artefacts of old runs miss fields that came later (options, openQuestions), so every field is
// read as optional: a missing list counts as empty, a missing artefact makes its metric null.

/** Every field optional and nullable, all the way down. */
type Loose<T> = T extends (infer U)[] ? Loose<U>[] : T extends object ? { [K in keyof T]?: Loose<T[K]> | null } : T;

export interface RunArtefacts {
  runId: string;
  /** ISO time of the run (from its id, else its summary). */
  time: string | null;
  /** Distinct `body.model` of the run's request.json artefacts. */
  models: string[];
  useCache: boolean | null;
  status: string | null;
  phase: string | null;
  input: { functional_requirements?: { id: string }[]; non_functional_requirements?: { id: string }[]; constraints?: { id: string }[] } | null;
  clarify: { issues?: Loose<ClarificationRecord>[] } | null;
  workflows: Loose<WorkflowAnalysis> | null;
  components: { components?: Loose<ComponentCandidate>[] } | null;
  mapping: { coverage?: Partial<CoverageSummary> } | null;
  model: {
    components?: Loose<Component>[];
    relationships?: Loose<Relationship>[];
    openQuestions?: Loose<OpenQuestion>[];
    stopped?: string | null;
    revision?: number | null;
  } | null;
  summary: { rows?: { step?: string; calls?: number; prompt?: number; completion?: number; ms?: number }[] } | null;
  /** Every `<step>/.../findings.json` of the run. */
  findings: { path: string; findings: Partial<Finding>[] }[];
  /** Paths of the run's raw.json artefacts that say `cached: true` (a replayed response). */
  cachedRaw: string[];
}

/** Steps (first path segment) with at least one replayed LLM response. */
export function cachedSteps(run: Pick<RunArtefacts, 'cachedRaw'>): string[] {
  return [...new Set(run.cachedRaw.map((p) => p.split('/')[0]!))].sort();
}

/**
 * Why a run cannot count as an independent sample for stability, or null when it can: its
 * summary must say `useCache: false` and none of its responses may be a cache replay.
 */
export function replayReason(run: Pick<RunArtefacts, 'useCache' | 'cachedRaw'>): string | null {
  if (run.useCache !== false) return run.useCache === true ? 'useCache' : 'useCache unknown';
  const steps = cachedSteps(run);
  return steps.length > 0 ? `cached ${steps.join(',')}` : null;
}

const list = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);
const strings = (v: (string | null | undefined)[] | null | undefined): string[] => list(v).filter((x): x is string => typeof x === 'string');
const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/** Counts of each value, `unknown` for a missing one. */
export function split(values: (string | null | undefined)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v ?? 'unknown'] = (out[v ?? 'unknown'] ?? 0) + 1;
  return out;
}

export type ReqKind = 'FR' | 'NFR' | 'constraint';

export function requirementKinds(input: RunArtefacts['input']): Map<string, ReqKind> {
  const kinds = new Map<string, ReqKind>();
  for (const r of list(input?.functional_requirements)) kinds.set(r.id, 'FR');
  for (const r of list(input?.non_functional_requirements)) kinds.set(r.id, 'NFR');
  for (const r of list(input?.constraints)) kinds.set(r.id, 'constraint');
  return kinds;
}

export function step1Metrics(clarify: RunArtefacts['clarify']) {
  if (!clarify) return null;
  const issues = list(clarify.issues);
  const questions = issues.filter((i) => typeof i.question === 'string' && i.question.trim() !== '');
  const withOptions = questions.filter((q) => {
    const n = list(q.options).length;
    return n === 3 && Number.isInteger(q.recommended) && (q.recommended as number) >= 0 && (q.recommended as number) < n;
  });
  return {
    issues: issues.length,
    questions: questions.length,
    questionsWith3OptionsAndRecommended: withOptions.length,
    optionsShare: share(withOptions.length, questions.length),
    /** Over all issues. */
    neededBy: split(issues.map((i) => i.neededBy)),
  };
}

export function step2Metrics(workflows: RunArtefacts['workflows'], kinds: Map<string, ReqKind>) {
  if (!workflows) return null;
  const ops = list(workflows.operations);
  const data = list(workflows.data);
  const rules = list(workflows.rules);
  const usersOfData = new Map<string, Set<string>>();
  const usersOfRule = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, key: string, op: string) => m.set(key, (m.get(key) ?? new Set()).add(op));
  const cited = new Set<string>();
  ops.forEach((op, i) => {
    const id = op.id ?? `#${i}`;
    for (const d of [...strings(op.reads), ...strings(op.writes)]) add(usersOfData, d, id);
    for (const r of strings(op.ruleIds)) add(usersOfRule, r, id);
    for (const s of list(op.sources)) if (s?.requirementId) cited.add(s.requirementId);
  });
  const citedOf = (kind: ReqKind) => {
    const all = [...kinds].filter(([, k]) => k === kind).map(([id]) => id);
    const n = all.filter((id) => cited.has(id)).length;
    return { cited: n, total: all.length, share: share(n, all.length) };
  };
  const singleUse = data.filter((d) => usersOfData.get(d.id ?? '')?.size === 1).length;
  const sharedRules = rules.filter((r) => (usersOfRule.get(r.id ?? '')?.size ?? 0) >= 2).length;
  return {
    operations: ops.length,
    workflows: list(workflows.workflows).length,
    data: data.length,
    dataSingleUseShare: share(singleUse, data.length),
    rules: rules.length,
    rulesSharedShare: share(sharedRules, rules.length),
    operationBasis: split(ops.map((o) => o.basis)),
    cited: { FR: citedOf('FR'), NFR: citedOf('NFR'), constraint: citedOf('constraint') },
    operationsWithoutActor: ops.filter((o) => list(o.actors).length === 0).length,
  };
}

const findingsOf = (run: Pick<RunArtefacts, 'findings'>, path: string) => run.findings.find((f) => f.path === path)?.findings ?? null;

export function step3Metrics(components: RunArtefacts['components'], findings: Partial<Finding>[] | null) {
  if (!components) return null;
  const comps = list(components.components);
  const resps = comps.flatMap((c) => list(c.responsibilities));
  return {
    components: comps.length,
    external: comps.filter((c) => c.kind === 'external_system').length,
    responsibilities: resps.length,
    responsibilityBasis: split(resps.map((r) => r?.basis)),
    /** null when the step left no findings.json. */
    unassignedOperations: findings === null ? null : findings.filter((f) => f.ruleId === 'STEP3-UNASSIGNED-OPERATION').length,
  };
}

export function step4Metrics(mapping: RunArtefacts['mapping']) {
  const c = mapping?.coverage;
  if (!c) return null;
  return {
    ...c,
    mappedShare: share(c.mapped ?? 0, c.targets ?? 0),
    criterionCoveredShare: share(c.criterionCovered ?? 0, c.criterionTargets ?? 0),
  };
}

export function modelMetrics(model: RunArtefacts['model']) {
  if (!model) return null;
  const comps = list(model.components);
  const rels = list(model.relationships);
  const resps = comps.flatMap((c) => list(c.responsibilities));
  const hasOpen = Array.isArray(model.openQuestions);
  const open = list(model.openQuestions);
  const assumed = open.filter((q) => typeof q.assumedAnswer === 'string' && q.assumedAnswer !== '');
  const touched = (key: 'componentIds' | 'responsibilityIds' | 'relationshipIds') => new Set(assumed.flatMap((q) => strings(q[key]))).size;
  const unsupported = rels.filter((r) => strings(r.sourceRequirementIds).length === 0).length;
  return {
    components: comps.length,
    external: comps.filter((c) => c.kind === 'external_system').length,
    responsibilities: resps.length,
    relationships: rels.length,
    unsupportedEdges: unsupported,
    unsupportedEdgesShare: share(unsupported, rels.length),
    relationshipBasis: split(rels.map((r) => r.basis)),
    responsibilityBasis: split(resps.map((r) => r?.basis)),
    // Models made before openQuestions existed say nothing about them: null, not 0.
    openQuestions: hasOpen ? open.length : null,
    assumedQuestions: hasOpen ? assumed.length : null,
    touchedByAssumed: hasOpen ? { components: touched('componentIds'), responsibilities: touched('responsibilityIds'), relationships: touched('relationshipIds') } : null,
    stopped: model.stopped ?? null,
    revision: typeof model.revision === 'number' ? model.revision : null,
  };
}

export function costMetrics(summary: RunArtefacts['summary']) {
  const rows = list(summary?.rows);
  if (rows.length === 0) return null;
  const sum = (f: (r: (typeof rows)[number]) => number | undefined) => rows.reduce((t, r) => t + (f(r) ?? 0), 0);
  return { calls: sum((r) => r.calls), tokens: sum((r) => (r.prompt ?? 0) + (r.completion ?? 0)), llmSeconds: Math.round(sum((r) => r.ms)) / 1000 };
}

// ---- FR grouping: which component(s) hold each functional requirement

/** Component id → the FRs it holds. An FR may sit in several components, or in none. */
export type Grouping = Map<string, Set<string>>;

/** Each component holds the FRs cited by the step 2 operations grouped into it (step 3). */
export function groupingFromOperations(components: RunArtefacts['components'], workflows: RunArtefacts['workflows'], frIds: Set<string>): Grouping | null {
  if (!components || !workflows) return null;
  const citedBy = new Map<string, string[]>();
  for (const op of list(workflows.operations)) {
    if (op.id) citedBy.set(op.id, list(op.sources).flatMap((s) => (s?.requirementId && frIds.has(s.requirementId) ? [s.requirementId] : [])));
  }
  const grouping: Grouping = new Map();
  list(components.components).forEach((c, i) => {
    grouping.set(c.id ?? `#${i}`, new Set(strings(c.operationIds).flatMap((op) => citedBy.get(op) ?? [])));
  });
  return grouping;
}

/** Each component of the final model holds the FRs its responsibilities name as source. */
export function groupingFromModel(model: RunArtefacts['model'], frIds: Set<string>): Grouping | null {
  if (!model) return null;
  const grouping: Grouping = new Map();
  list(model.components).forEach((c, i) => {
    grouping.set(c.id ?? `#${i}`, new Set(list(c.responsibilities).flatMap((r) => strings(r?.sourceRequirementIds)).filter((id) => frIds.has(id))));
  });
  return grouping;
}

/** Two FRs are together when some component holds both. An FR held by no component is with nothing. */
export function together(g: Grouping, a: string, b: string): boolean {
  for (const frs of g.values()) if (frs.has(a) && frs.has(b)) return true;
  return false;
}

const pairsOf = (ids: string[]): [string, string][] => {
  const sorted = [...ids].sort();
  const out: [string, string][] = [];
  for (let i = 0; i < sorted.length; i += 1) for (let j = i + 1; j < sorted.length; j += 1) out.push([sorted[i]!, sorted[j]!]);
  return out;
};

/** Share of FR pairs on which two groupings agree (both together or both apart). null below two FRs. */
export function randIndex(a: Grouping, b: Grouping, frIds: string[]): number | null {
  const pairs = pairsOf(frIds);
  if (pairs.length === 0) return null;
  return pairs.filter(([x, y]) => together(a, x, y) === together(b, x, y)).length / pairs.length;
}

/** The distinct non-empty FR sets of the components, as `FR-1,FR-2` keys. */
export function frSets(g: Grouping): Set<string> {
  return new Set([...g.values()].filter((s) => s.size > 0).map((s) => [...s].sort().join(',')));
}

/** Jaccard of the two runs' sets of component FR sets. null when both have none. */
export function jaccard(a: Set<string>, b: Set<string>): number | null {
  const union = new Set([...a, ...b]);
  if (union.size === 0) return null;
  return [...a].filter((x) => b.has(x)).length / union.size;
}

export function matrix(n: number, f: (i: number, j: number) => number | null): (number | null)[][] {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => f(i, j)));
}

/** FR pairs together in some runs and apart in others, most evenly split first. */
export function unstablePairs(groupings: Grouping[], frIds: string[]) {
  const out = [];
  for (const [a, b] of pairsOf(frIds)) {
    const n = groupings.filter((g) => together(g, a, b)).length;
    if (n > 0 && n < groupings.length) out.push({ pair: [a, b] as [string, string], together: n, apart: groupings.length - n });
  }
  return out.sort((x, y) => Math.min(y.together, y.apart) - Math.min(x.together, x.apart) || x.pair.join().localeCompare(y.pair.join()));
}

export interface GroupingReport {
  source: string;
  runIds: string[];
  frIds: string[];
  /** Per run: FRs held by no component. */
  unplaced: Record<string, number>;
  rand: (number | null)[][];
  jaccard: (number | null)[][];
  unstablePairs: ReturnType<typeof unstablePairs>;
}

/** Rand and Jaccard between every two runs over the FRs all of them have in their input. */
export function compareGroupings(source: string, runs: { runId: string; grouping: Grouping; frIds: Set<string> }[]): GroupingReport {
  const frIds = runs.length === 0 ? [] : [...runs[0]!.frIds].filter((id) => runs.every((r) => r.frIds.has(id))).sort();
  const sets = runs.map((r) => frSets(r.grouping));
  return {
    source,
    runIds: runs.map((r) => r.runId),
    frIds,
    unplaced: Object.fromEntries(runs.map((r) => [r.runId, frIds.filter((id) => ![...r.grouping.values()].some((s) => s.has(id))).length])),
    rand: matrix(runs.length, (i, j) => (i === j ? 1 : randIndex(runs[i]!.grouping, runs[j]!.grouping, frIds))),
    jaccard: matrix(runs.length, (i, j) => (i === j ? 1 : jaccard(sets[i]!, sets[j]!))),
    unstablePairs: unstablePairs(runs.map((r) => r.grouping), frIds),
  };
}

/** The off-diagonal values of a symmetric matrix, each pair once. */
export function offDiagonal(m: (number | null)[][]): number[] {
  const out: number[] = [];
  m.forEach((row, i) => row.forEach((v, j) => j > i && v !== null && out.push(v)));
  return out;
}

// ---- Per run, then across runs

/**
 * Steps whose LLM call failed (a blocking `LLM-` finding). Such a step still writes an output, an
 * empty one, so steps 1–4 count as missing for that run rather than as zero.
 */
export function failedSteps(run: Pick<RunArtefacts, 'findings'>): string[] {
  const failed = run.findings.filter((f) => f.findings.some((x) => x.severity === 'blocking' && x.ruleId?.startsWith('LLM-')));
  return [...new Set(failed.map((f) => f.path.split('/')[0]!))].sort();
}

export function runMetrics(run: RunArtefacts) {
  const kinds = requirementKinds(run.input);
  const failed = failedSteps(run);
  const ok = <T>(step: string, value: T): T | null => (failed.includes(step) ? null : value);
  return {
    failedSteps: failed,
    step1: ok('1-clarify', step1Metrics(run.clarify)),
    step2: ok('2-workflows', step2Metrics(run.workflows, kinds)),
    step3: ok('3-components', step3Metrics(run.components, findingsOf(run, '3-components/findings.json'))),
    step4: ok('4-mapping', step4Metrics(run.mapping)),
    model: modelMetrics(run.model),
    cost: costMetrics(run.summary),
  };
}
export type RunMetrics = ReturnType<typeof runMetrics>;

/** Numeric leaves as dotted keys (`step2.cited.FR.share`); strings and nulls are left out. */
export function flatten(value: unknown, prefix = ''): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof value === 'number' && Number.isFinite(value)) out[prefix] = value;
  else if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) Object.assign(out, flatten(v, prefix ? `${prefix}.${k}` : k));
  }
  return out;
}

export interface Stat {
  n: number;
  min: number;
  mean: number;
  max: number;
}

export function stat(values: number[]): Stat | null {
  if (values.length === 0) return null;
  return { n: values.length, min: Math.min(...values), mean: values.reduce((a, b) => a + b, 0) / values.length, max: Math.max(...values) };
}

/**
 * min / mean / max of each metric over the runs that have it. A split value a run lacks
 * (`operationBasis.unknown` when no operation is unknown) is 0 for a run that has the split at all.
 */
export function aggregate(metrics: RunMetrics[]): Record<string, Stat> {
  const flat = metrics.map((m) => flatten(m));
  const keys = [...new Set(flat.flatMap((f) => Object.keys(f)))].sort();
  const splitKey = /^(.*\.(neededBy|operationBasis|responsibilityBasis|relationshipBasis))\./;
  const out: Record<string, Stat> = {};
  for (const key of keys) {
    const parent = splitKey.exec(key)?.[1];
    const values = metrics.flatMap((m, i) => {
      if (key in flat[i]!) return [flat[i]![key]!];
      if (parent && parent.split('.').reduce<any>((o, k) => o?.[k], m) != null) return [0];
      return [];
    });
    const s = stat(values);
    if (s) out[key] = s;
  }
  return out;
}

/** Findings by step and rule over the runs: occurrences and how many runs have the rule. */
export function findingCounts(runs: Pick<RunArtefacts, 'runId' | 'findings'>[]) {
  const counts = new Map<string, { step: string; ruleId: string; severity: string; total: number; runs: Set<string> }>();
  for (const run of runs) {
    for (const { path, findings } of run.findings) {
      const step = path.split('/')[0]!;
      if (!/^[0-8]-/.test(step)) continue;
      for (const f of findings) {
        const ruleId = f.ruleId ?? 'unknown';
        const key = `${step} ${ruleId}`;
        const c = counts.get(key) ?? { step, ruleId, severity: f.severity ?? 'unknown', total: 0, runs: new Set() };
        c.total += 1;
        c.runs.add(run.runId);
        counts.set(key, c);
      }
    }
  }
  return [...counts.values()]
    .map((c) => ({ step: c.step, ruleId: c.ruleId, severity: c.severity, total: c.total, runs: c.runs.size }))
    .sort((a, b) => a.step.localeCompare(b.step) || b.total - a.total || a.ruleId.localeCompare(b.ruleId));
}

/** `2026-11-18T16-30-51-202Z` → `2026-11-18T16:30:51.202Z`; null for an id that is not a time. */
export function runIdTime(runId: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(runId);
  return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z` : null;
}
