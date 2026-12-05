// Pure metrics over one run carried through stages 4.2–4.8 (eval/pipeline-report.ts loads the artefacts from the
// run store; eval/pipeline-carry.ts makes the scripted reviewer decisions). No LLM, no database here.
// Every artefact is read loosely: a missing artefact makes its metrics null, a missing list counts as empty.

type Json = Record<string, any>;

/** The artefacts of one run that the metrics read; null when the run does not have it. */
export interface PipelineArtefacts {
  caseName: string;
  runId: string;
  summary: Json | null;
  input: Json | null;
  clarify: Json | null;
  workflows: Json | null;
  /** Step 4's mapping (revision 0). */
  mapping: Json | null;
  /** The mapping of the final revision: step 4 for revision 0, else step 7's. */
  finalMapping: Json | null;
  model: Json | null;
  reviews: Json | null;
  quantum: { rounds: number; proposal: Json | null; analysis: Json | null; options: Json | null; selection: Json | null };
  style: { output: Json | null; decisions: Json[] | null };
  integration: { output: Json | null; findings: Json[] | null; decisions: Json[] | null };
  deployment: { state: Json | null; model: Json | null; findings: Json[] | null; decisions: Json | null };
  carry: Json | null;
  /** Paths of raw.json artefacts that are a cache replay (`cached: true`). */
  cachedRaw: string[];
}

/** Step 1 gold expectations (cases/<case>/gold/1-clarify.json): issues that must be raised, questions already answered by the input. */
export interface ClarifyGold {
  mustRaise: { id: string; requirementId: string; questionPattern: string }[];
  alreadyInInput: { id: string; requirementId: string; questionPattern: string }[];
}

const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/** Counts of each value; a missing value counts as `unknown`. */
export function counts(values: unknown[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) {
    const k = typeof v === 'string' && v !== '' ? v : 'unknown';
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

// ------------------------------------------------------------------ 4.2–4.3 (steps 0–8)

export function requirementMetrics(input: Json | null) {
  if (!input) return null;
  const fr = list(input.functional_requirements);
  const all = [...fr, ...list(input.non_functional_requirements), ...list(input.constraints)];
  return {
    fr: fr.length,
    nfr: list(input.non_functional_requirements).length,
    constraints: list(input.constraints).length,
    acceptanceCriteria: all.reduce((n, r) => n + strings(r.acceptance_criteria).length, 0),
  };
}

const matches = (pattern: string, text: string) => new RegExp(pattern, 'iu').test(text);

export function questionMetrics(clarify: Json | null, gold: ClarifyGold | null = null) {
  if (!clarify) return null;
  const issues = list(clarify.issues);
  const questions = issues.filter((i) => typeof i.question === 'string' && i.question.trim() !== '');
  const withOptions = questions.filter((q) => strings(q.options).length === 3 && Number.isInteger(q.recommended));
  const hits = (item: ClarifyGold['mustRaise'][number]) =>
    questions.filter((q) => strings(q.requirementIds).includes(item.requirementId) && matches(item.questionPattern, String(q.question))).length;
  return {
    issues: issues.length,
    questions: questions.length,
    neededBy: counts(questions.map((q) => q.neededBy)),
    withThreeOptions: withOptions.length,
    /** Gold checks where the case has them: each must-raise item hit, and questions on what the input already says. */
    gold: gold ? {
      mustRaiseHit: gold.mustRaise.filter((m) => hits(m) > 0).length,
      mustRaise: gold.mustRaise.length,
      alreadyInInputAsked: gold.alreadyInInput.reduce((n, m) => n + hits(m), 0),
    } : null,
  };
}

/**
 * Coverage of a mapping, for acceptance criteria and for whole requirements (the cases without criteria):
 * covered, partial, system-wide, and mapped to at least one component, over the targets of the input.
 */
export function coverageMetrics(mapping: Json | null, input: Json | null) {
  if (!mapping) return null;
  const r = requirementMetrics(input);
  const isCriterion = (m: Json) => m.target && m.target.criterionIndex !== null && m.target.criterionIndex !== undefined;
  const of = (records: Json[], targets: number) => {
    const covered = records.filter((m) => m.status === 'covered').length;
    const mapped = records.filter((m) => strings(m.componentIds).length > 0).length;
    return {
      targets, covered, mapped,
      partial: records.filter((m) => m.status === 'partial').length,
      systemWide: records.filter((m) => m.status === 'system_wide').length,
      coveredShare: share(covered, targets), mappedShare: share(mapped, targets),
    };
  };
  const records = list(mapping.mappings);
  return {
    criteria: of(records.filter(isCriterion), r?.acceptanceCriteria ?? 0),
    requirements: of(records.filter((m) => m.target && !isCriterion(m)), r ? r.fr + r.nfr + r.constraints : 0),
  };
}

export function modelMetrics(model: Json | null) {
  if (!model) return null;
  const components = list(model.components);
  const relationships = list(model.relationships);
  const responsibilities = components.flatMap((c) => list(c.responsibilities));
  const unsupported = relationships.filter((r) => strings(r.sourceRequirementIds).length === 0);
  const unknown = [...responsibilities, ...relationships].filter((r) => r.basis === 'unknown').length;
  return {
    components: components.filter((c) => c.kind !== 'external_system').length,
    externalSystems: components.filter((c) => c.kind === 'external_system').length,
    responsibilities: responsibilities.length,
    relationships: relationships.length,
    unsupportedRelationships: unsupported.length,
    unsupportedShare: share(unsupported.length, relationships.length),
    relationshipBasis: counts(relationships.map((r) => r.basis)),
    /** Responsibilities and relationships marked `unknown`, over both. */
    unknownShare: share(unknown, responsibilities.length + relationships.length),
    modes: counts(relationships.map((r) => r.mode)),
    revision: typeof model.revision === 'number' ? model.revision : null,
    stopped: typeof model.stopped === 'string' ? model.stopped : null,
    openIssues: strings(model.openIssueIds).length,
    openQuestions: list(model.openQuestions).length,
  };
}

export function dataPolicyMetrics(workflows: Json | null) {
  if (!workflows) return null;
  return counts(list(workflows.data).map((d) => d.policy));
}

// ------------------------------------------------------------------ 4.4–4.8

export function reviewMetrics(reviews: Json | null) {
  const all = list(reviews?.reviews);
  const last = all.at(-1);
  return last ? { decision: String(last.decision), revision: last.revision as number, reviews: all.length } : null;
}

export function quantumMetrics(q: PipelineArtefacts['quantum']) {
  if (!q.proposal && !q.analysis) return null;
  const partitions = q.options?.partitions ?? null;
  const proposals = list(q.options?.count?.record?.proposals);
  return {
    components: list(q.proposal?.components).length,
    edges: list(q.proposal?.edges).length,
    stores: list(q.proposal?.stores).length,
    rounds: q.rounds,
    searchStatus: q.analysis?.search?.status ?? null,
    feasible: typeof q.analysis?.feasibleCount === 'number' ? q.analysis.feasibleCount : null,
    frontier: list(q.analysis?.frontier).length,
    llmPartitions: partitions ? { proposed: partitions.summary?.llmProposed ?? 0, valid: partitions.summary?.llmValid ?? 0, agreeing: strings(partitions.summary?.agreements).length, agreesWithLeader: Boolean(partitions.summary?.llmAgreesWithLeader) } : null,
    countProposals: proposals.map((p) => Number(p.llmCount)),
    /** Proposals whose count the guard changed. */
    guardCapped: proposals.filter((p) => p.guardedCount !== p.llmCount).length,
    leaderK: q.options?.leader?.k ?? null,
    confirmed: q.selection ? { k: q.selection.k as number, option: (q.selection.option as string | null) ?? null, guard: String(q.selection.guardStatus) } : null,
  };
}

export function styleMetrics(s: PipelineArtefacts['style']) {
  if (!s.output) return null;
  const last = list(s.decisions).at(-1);
  return {
    state: String(s.output.state),
    top: list(s.output.bundles)[0]?.l1 ?? null,
    requiredCards: list(s.output.cards).filter((c) => c.required).length,
    decision: last ? { decision: String(last.decision), l1: last.l1 ?? null } : null,
  };
}

export function integrationMetrics(i: PipelineArtefacts['integration']) {
  if (!i.output) return null;
  const findings = list(i.findings);
  const obligations = list(i.output.obligations);
  const placed = obligations.filter((o) => o.status === 'assigned' || o.status === 'deployment').length;
  const last = list(i.decisions).at(-1);
  return {
    connectors: list(i.output.connectors).length,
    connectorKinds: counts(list(i.output.connectors).map((c) => c.kind)),
    findingsByFamily: counts(findings.map((f) => f.family)),
    findingsBySeverity: counts(findings.map((f) => f.severity)),
    reflexion: {
      convergent: strings(i.output.reflexion?.convergent).length,
      divergent: strings(i.output.reflexion?.divergent).length,
      absent: strings(i.output.reflexion?.absent).length,
    },
    obligations: obligations.length,
    obligationStatus: counts(obligations.map((o) => o.status)),
    /** Obligations assigned to quanta or handed to deployment, over all. */
    obligationCoverage: share(placed, obligations.length),
    provisional: Boolean(i.output.provisional),
    decision: last ? { decision: String(last.decision), provisional: Boolean(last.provisional) } : null,
  };
}

export function deploymentMetrics(d: PipelineArtefacts['deployment']) {
  if (!d.state || !d.model) return null;
  const facts = list(d.state.facts);
  const nodes = list(d.model.nodes);
  const deployments = list(d.model.deployments);
  const findings = list(d.findings);
  const last = list(d.decisions?.decisions).at(-1);
  return {
    facts: facts.length,
    factKinds: counts(facts.map((f) => f.kind)),
    factBasis: counts(facts.map((f) => f.basis)),
    nodes: nodes.length,
    nodeKinds: counts(nodes.map((n) => n.kind)),
    artifacts: list(d.model.artifacts).length,
    paths: list(d.model.paths).length,
    findingsByRule: counts(findings.map((f) => `${f.severity}:${f.ruleId}`)),
    /** Nodes and deployments (artifact on node) resting on an explicit requirement fact. */
    explicitNodes: share(nodes.filter((n) => n.basis === 'explicit').length, nodes.length),
    explicitDeployments: share(deployments.filter((x) => x.basis === 'explicit').length, deployments.length),
    decision: last ? { decision: String(last.decision), provisional: Boolean(last.provisional) } : null,
  };
}

// ------------------------------------------------------------------ cost

export interface StageCost { calls: number; cached: number; tokens: number; seconds: number }

const STAGE_OF_STEP: Record<string, string> = {
  '1-clarify': '4.2', '2-workflows': '4.3', '3-components': '4.3', '4-mapping': '4.3',
  '5-interactions': '4.3', '6-characteristics': '4.3', '7-restructure': '4.3', '8-render': '4.3',
};

/** Calls, replayed calls, tokens (prompt + completion) and LLM seconds per stage, from the run summary and the 4.5/4.8 usage records. */
export function costMetrics(a: Pick<PipelineArtefacts, 'summary' | 'quantum' | 'deployment' | 'cachedRaw'>): Record<string, StageCost> {
  const out: Record<string, StageCost> = {};
  const add = (stage: string, c: Partial<StageCost>) => {
    const t = (out[stage] ??= { calls: 0, cached: 0, tokens: 0, seconds: 0 });
    t.calls += c.calls ?? 0;
    t.cached += c.cached ?? 0;
    t.tokens += c.tokens ?? 0;
    t.seconds += c.seconds ?? 0;
  };
  for (const r of list(a.summary?.rows)) {
    const stage = STAGE_OF_STEP[String(r.step).split('@')[0]!];
    if (stage) add(stage, { calls: Number(r.calls ?? 0), tokens: Number(r.prompt ?? 0) + Number(r.completion ?? 0), seconds: Number(r.ms ?? 0) / 1000 });
  }
  for (const p of a.cachedRaw) {
    const stage = STAGE_OF_STEP[p.split('/')[0]!];
    if (stage) add(stage, { cached: 1 });
  }
  const usage = (stage: string, calls: Json[]) => {
    for (const u of calls) {
      add(stage, { calls: Number(u.attempts ?? 1), cached: u.cached ? 1 : 0, tokens: Number(u.usage?.promptTokens ?? 0) + Number(u.usage?.completionTokens ?? 0), seconds: Number(u.latencyMs ?? 0) / 1000 });
    }
  };
  usage('4.5', [...list(a.quantum.options?.partitions?.usage), ...list(a.quantum.options?.count?.usage)]);
  usage('4.8', list(a.deployment.state?.usage ? [a.deployment.state.usage] : []));
  const total: StageCost = { calls: 0, cached: 0, tokens: 0, seconds: 0 };
  for (const c of Object.values(out)) {
    total.calls += c.calls;
    total.cached += c.cached;
    total.tokens += c.tokens;
    total.seconds += c.seconds;
  }
  return { ...out, total };
}

// ------------------------------------------------------------------ one run

export function pipelineMetrics(a: PipelineArtefacts, gold: ClarifyGold | null = null) {
  return {
    caseName: a.caseName,
    runId: a.runId,
    requirements: requirementMetrics(a.input),
    questions: questionMetrics(a.clarify, gold),
    coverageStep4: coverageMetrics(a.mapping, a.input),
    coverageFinal: coverageMetrics(a.finalMapping, a.input),
    model: modelMetrics(a.model),
    dataPolicy: dataPolicyMetrics(a.workflows),
    review: reviewMetrics(a.reviews),
    quantum: quantumMetrics(a.quantum),
    style: styleMetrics(a.style),
    integration: integrationMetrics(a.integration),
    deployment: deploymentMetrics(a.deployment),
    stages: list(a.carry?.outcomes).map((o) => ({ stage: String(o.stage), ok: Boolean(o.ok), note: String(o.note ?? '') })),
    cost: costMetrics(a),
  };
}
export type PipelineMetrics = ReturnType<typeof pipelineMetrics>;
