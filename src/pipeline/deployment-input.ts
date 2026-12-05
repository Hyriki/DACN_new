import type { ClarificationRecord } from '../contracts/clarification.js';
import { SystemInput } from '../contracts/input.js';
import type { Connector, DeploymentInput, IntegratedQuantum, LaterQuestion } from '../steps/14-deployment/contract.js';
import type { RunHandle } from '../store/run-store.js';
import { questionKey, resolveAnswers } from './answers.js';
import { list, object, operationHolders, revisionCharacteristics, revisionComponents, revisionMapping, strings } from './revision-artefacts.js';

// Stage 4.8 (ADR 0007 point 2): what the deployment step reads, gathered from the run — the accepted revision's
// model, step 6, step 1's `later` questions with the Solution Architect's or the assumed answers, step 2's data
// held by internal components, and stage 4.7's quanta and connectors. Plus the traceability rows of the
// drill-down (component → requirement / acceptance criterion).

/** The request cannot be carried out in the run's present state (HTTP 409). */
export class DeploymentRefused extends Error {}
/** The request names things that do not exist or is incomplete (HTTP 400). */
export class DeploymentBadRequest extends Error {}

export const integrationPath = (revision: number) => `13-integration/rev-${revision}`;

/** How far stage 4.7 is for the revision: 4.8 needs it computed, not approved; a provisional or STALE 4.7 is reported. */
export interface IntegrationReadiness {
  computed: boolean;
  /** The last 4.7 decision, if any. */
  decision: string | null;
  approved: boolean;
  provisional: boolean;
  stale: boolean;
  note: string | null;
}

export async function integrationReadiness(run: RunHandle, revision: number): Promise<IntegrationReadiness> {
  const dir = integrationPath(revision);
  const [output, decisionsFile] = await Promise.all([run.json(`${dir}/output.json`), run.json(`${dir}/decisions.json`)]);
  if (!output) return { computed: false, decision: null, approved: false, provisional: false, stale: false, note: `Stage 4.7 has not been computed for revision ${revision}.` };
  const decisions = list(Array.isArray(decisionsFile) ? decisionsFile : object(decisionsFile).decisions);
  const last = decisions.at(-1) ?? null;
  const decision = typeof last?.decision === 'string' ? last.decision : null;
  const approved = decision === 'HUMAN_APPROVED';
  const out = object(output);
  const stale = out.stale === true || out.status === 'STALE' || last?.stale === true || last?.status === 'STALE';
  const provisional = out.provisional === true || last?.provisional === true || (approved && list(out.findings).some((f) => f.severity === 'warning' && f.resolved !== true));
  const note = stale ? 'Stage 4.7 is STALE: its input changed after it was computed or decided.'
    : !decision ? 'Stage 4.7 is computed but not decided yet; 4.8 goes on with it.'
    : decision === 'HUMAN_REJECTED' ? 'Stage 4.7 was rejected; 4.8 goes on with its output, which may change.'
    : provisional ? 'Stage 4.7 is approved as provisional.' : null;
  return { computed: true, decision, approved, provisional, stale, note };
}

function laterQuestions(issues: ClarificationRecord[], answers: unknown): LaterQuestion[] {
  const given = list(object(answers).answers).flatMap((a) => (typeof a.question === 'string' && typeof a.answer === 'string'
    ? [{ question: a.question, requirementIds: strings(a.requirementIds), answer: a.answer }] : []));
  const { assumed } = resolveAnswers(issues, given);
  const answerOf = new Map(given.map((a) => [questionKey(a.question), a.answer]));
  return issues.filter((i) => i.neededBy === 'later' && typeof i.question === 'string').map((i) => ({
    id: i.id, requirementIds: i.requirementIds, question: i.question!, answer: answerOf.get(questionKey(i.question!)) ?? null, assumedAnswer: assumed.get(i.id) ?? null,
  }));
}

/** The step input for the accepted `revision`; refuses when 4.7 or a needed artefact is missing. */
export async function deploymentInput(run: RunHandle, revision: number): Promise<DeploymentInput> {
  const model = object(await run.json('model.json'));
  if (model.revision !== revision) throw new DeploymentRefused(`Revision ${revision} is not the current component model.`);
  const parsed = SystemInput.safeParse(await run.json('0-input/output.json'));
  if (!parsed.success) throw new DeploymentRefused('The run has no valid source requirements.');
  const integration = object(await run.json(`${integrationPath(revision)}/output.json`));
  if (!Array.isArray(integration.quanta)) throw new DeploymentRefused(`Stage 4.7 has not been computed for revision ${revision}; compute the system integration first.`);
  const [clarify, answers, workflows, components, characteristics] = await Promise.all([
    run.json('1-clarify/output.json'), run.json('answers.json'), run.json('2-workflows/output.json'), revisionComponents(run, revision), revisionCharacteristics(run, revision),
  ]);

  const all = list(model.components).map((c) => ({ id: String(c.id), name: String(c.name ?? c.id), kind: String(c.kind ?? 'component') }));
  const internal = new Set(all.filter((c) => c.kind !== 'external_system').map((c) => c.id));
  const holder = operationHolders(components);
  const stores = list(object(workflows).data).flatMap((d) => {
    const componentIds = [...new Set([...strings(d.readBy), ...strings(d.writtenBy)].map((op) => holder.get(op)).filter((c): c is string => !!c && internal.has(c)))].sort();
    return componentIds.length ? [{ id: String(d.id), name: String(d.name ?? d.id), componentIds, policy: typeof d.policy === 'string' ? d.policy : 'unknown' }] : [];
  });
  const quanta: IntegratedQuantum[] = list(integration.quanta).map((q) => ({
    id: String(q.id), componentIds: strings(q.componentIds), name: String(q.name ?? q.id), style: typeof q.style === 'string' ? q.style : 'unknown',
    ...(typeof q.styleSource === 'string' ? { styleSource: q.styleSource } : {}),
    distribution: q.distribution === 'single_node' || q.distribution === 'multiple_nodes' ? q.distribution : 'unknown',
  }));
  const kinds = new Set(['call', 'message', 'shared_data']);
  const connectors: Connector[] = list(integration.connectors).map((c) => ({
    id: String(c.id), fromQuantum: String(c.fromQuantum), toQuantum: String(c.toQuantum),
    communication: c.communication === 'sync' || c.communication === 'async' ? c.communication : 'unknown',
    kind: kinds.has(c.kind) ? c.kind : 'unknown', relationshipIds: strings(c.relationshipIds), storeIds: strings(c.storeIds),
    sourceRequirementIds: strings(c.sourceRequirementIds),
    ...(typeof c.consistency === 'string' ? { consistency: c.consistency } : {}), ...(typeof c.coordination === 'string' ? { coordination: c.coordination } : {}),
  }));
  return {
    input: parsed.data,
    components: all,
    relationships: list(model.relationships).map((r) => ({ id: String(r.id), from: String(r.from), to: String(r.to) })),
    characteristics: list(characteristics.characteristics).map((c) => ({
      id: String(c.id), quality: String(c.quality), name: String(c.name ?? c.id), sourceRequirementIds: strings(c.sourceRequirementIds),
      componentIds: strings(c.componentIds), goal: String(c.goal ?? ''), conditions: typeof c.conditions === 'string' ? c.conditions : null,
    })),
    laterQuestions: laterQuestions(list(object(clarify).issues) as unknown as ClarificationRecord[], answers),
    quanta,
    connectors,
    stores,
  };
}

/** One row of the drill-down: a requirement or acceptance criterion a component carries, with its label. */
export interface TraceRow {
  requirementId: string;
  /** 0-based acceptance criterion; null for the requirement as a whole. */
  criterionIndex: number | null;
  text: string;
  /** Step 4/7 mapping status. */
  status: string;
  /** covered → explicit, partial or system_wide → inferred, anything else → unknown. */
  label: 'explicit' | 'inferred' | 'unknown';
}

/** Component id → the requirements and criteria mapped to it in the revision. */
export async function traceRows(run: RunHandle, revision: number, input: DeploymentInput): Promise<Record<string, TraceRow[]>> {
  const requirements = [...input.input.functional_requirements, ...input.input.non_functional_requirements, ...input.input.constraints];
  const mapping = await revisionMapping(run, revision);
  const out: Record<string, TraceRow[]> = {};
  for (const m of list(mapping.mappings)) {
    const target = object(m.target);
    const r = requirements.find((x) => x.id === target.requirementId);
    if (!r) continue;
    const criterionIndex = typeof target.criterionIndex === 'number' ? target.criterionIndex : null;
    const status = String(m.status ?? 'unknown');
    const label = status === 'covered' ? 'explicit' : status === 'partial' || status === 'system_wide' ? 'inferred' : 'unknown';
    const text = criterionIndex === null ? r.text : r.acceptance_criteria[criterionIndex] ?? r.text;
    for (const c of strings(m.componentIds)) (out[c] ??= []).push({ requirementId: r.id, criterionIndex, text, status, label });
  }
  return out;
}
