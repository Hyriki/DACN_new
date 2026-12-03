import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { SystemInput } from '../contracts/input.js';
import type { RunHandle } from '../store/run-store.js';
import { readReviews } from './review-run.js';

// Stage 4.5 handoff without a download/upload step: the server builds the package from the run's
// own artefacts (the browser cannot change it), checks it, and writes it to a folder that Quantum
// Studio reads (<repo>/.runtime/quantum-handoff/inbox). Quantum writes what happened to it to
// receipts/<handoff_id>.json; the DACN UI shows that receipt. Both apps run on the same machine.

export const HANDOFF_FORMAT = 'dacn-quantum-handoff';
export const HANDOFF_VERSION = '1.0';
/** A package larger than this is refused; Quantum refuses larger files too. */
export const MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
const MAX_RECEIPT_BYTES = 256 * 1024;
export const HANDOFF_ID = /^[A-Za-z0-9_.-]{1,160}$/;

export class HandoffRefused extends Error {}

/** <repo>/.runtime/quantum-handoff next to the DACN_new folder, unless QUANTUM_HANDOFF_DIR says otherwise. */
export function handoffDir(root: string, env: Record<string, string | undefined> = process.env): string {
  return env.QUANTUM_HANDOFF_DIR?.trim() ? resolve(env.QUANTUM_HANDOFF_DIR.trim()) : resolve(root, '..', '.runtime', 'quantum-handoff');
}

/** JSON with sorted keys and no spaces, as Quantum's `json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False)`. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const object = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
const list = (value: unknown): Record<string, any>[] => Array.isArray(value) ? value.map(object) : [];

async function revisionOutput(run: RunHandle, step: string, revision: number) {
  return (await run.json(`${step}/rev-${revision}/output.json`)) ?? (await run.json(`${step}/output.json`));
}

/** Reference checks Quantum would refuse the package for, reported before anything is written. */
export function referenceProblems(input: SystemInput, model: Record<string, any>, mapping: Record<string, any>, characteristics: Record<string, any>): string[] {
  const requirements = new Set([...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r) => r.id));
  const components = list(model.components).map((c) => String(c.id ?? ''));
  const componentSet = new Set(components);
  const problems: string[] = [];
  if (components.length === 0) problems.push('The model has no components.');
  if (components.some((id) => !id) || componentSet.size !== components.length) problems.push('Component IDs must be present and unique.');
  for (const component of list(model.components)) {
    for (const responsibility of list(component.responsibilities)) {
      const unknown = (responsibility.sourceRequirementIds ?? []).filter((id: string) => !requirements.has(id));
      if (unknown.length) problems.push(`Responsibility ${responsibility.id} cites unknown requirements: ${unknown.join(', ')}.`);
    }
  }
  for (const relationship of list(model.relationships)) {
    if (!componentSet.has(relationship.from) || !componentSet.has(relationship.to)) problems.push(`Relationship ${relationship.id} references an unknown component.`);
  }
  for (const record of list(mapping.mappings)) {
    if (!requirements.has(object(record.target).requirementId)) problems.push(`Mapping ${record.id} cites an unknown requirement.`);
    const unknown = (record.componentIds ?? []).filter((id: string) => !componentSet.has(id));
    if (unknown.length) problems.push(`Mapping ${record.id} cites unknown components: ${unknown.join(', ')}.`);
  }
  for (const record of list(characteristics.characteristics)) {
    const unknown = (record.componentIds ?? []).filter((id: string) => !componentSet.has(id));
    if (unknown.length) problems.push(`Characteristic ${record.id} cites unknown components: ${unknown.join(', ')}.`);
  }
  return problems;
}

export interface HandoffRecord {
  handoffId: string;
  revision: number;
  reviewId: string;
  packageSha256: string;
  bytes: number;
  file: string;
  sentAt: string;
  artefactPath: string;
}

/** Builds, checks and delivers the package for the current, accepted revision. */
export async function sendQuantumHandoff(root: string, run: RunHandle, revision: number, now: Date = new Date(), dir = handoffDir(root)): Promise<HandoffRecord> {
  const model = object(await run.json('model.json'));
  if (model.revision !== revision) throw new HandoffRefused('The requested revision is not the current component model.');
  const review = [...await readReviews(run)].reverse().find((item) => item.revision === revision);
  if (review?.decision !== 'accept') throw new HandoffRefused(`Revision ${revision} has no Human Review "accept"; accept it in stage 4.4 first.`);
  const parsedInput = SystemInput.safeParse(await run.json('0-input/output.json'));
  if (!parsedInput.success) throw new HandoffRefused('The run has no valid source requirements.');
  const restructure = revision > 0 ? object(await run.json(`7-restructure/rev-${revision - 1}/output.json`)) : null;
  const [workflows, initialMapping, interactions, characteristics, llmReview, summary] = await Promise.all([
    run.json('2-workflows/output.json'), run.json('4-mapping/output.json'),
    revisionOutput(run, '5-interactions', revision), revisionOutput(run, '6-characteristics', revision),
    run.json(`10-llm-review/rev-${revision}/output.json`), run.summary(),
  ]);
  const mapping = revision === 0 ? initialMapping : restructure?.mapping ?? null;
  const missing = Object.entries({ workflows, mapping, interactions, characteristics }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new HandoffRefused(`The run has no ${missing.join(', ')} for revision ${revision}; finish the DACN pipeline first.`);
  const problems = referenceProblems(parsedInput.data, model, object(mapping), object(characteristics));
  if (problems.length) throw new HandoffRefused(`The package would be refused by Quantum: ${problems.slice(0, 5).join(' ')}`);

  const fresh = summary?.useCache === false;
  const origin = fresh ? 'LLM_PROPOSAL' : 'CACHE_OR_PREPARED_FIXTURE_ORIGIN_UNRESOLVED';
  const handoffId = `${run.caseName}__${run.runId}__rev${revision}__${randomBytes(4).toString('hex')}`;
  if (!HANDOFF_ID.test(handoffId)) throw new HandoffRefused('The case or run name cannot form a handoff ID.');
  const advisory = object(llmReview);
  const pkg = {
    format: HANDOFF_FORMAT,
    schema_version: HANDOFF_VERSION,
    source: {
      repository: 'https://github.com/XuanSang2005/DACN_new',
      handoff_id: handoffId,
      case_id: run.caseName,
      run_id: run.runId,
      model_revision: revision,
      run_model_origin: origin,
      inference_status: fresh ? 'FRESH_LLM_RUN' : summary?.useCache === true ? 'CACHE_REPLAY_POSSIBLE' : 'NOT_RECORDED',
      review_id: review.id,
      review_decision: review.decision,
      review_comment: review.comment,
      exported_at: now.toISOString(),
      delivery: 'SHARED_FOLDER',
    },
    provenance: {
      requirements: 'SOURCE_REQUIREMENT', workflows: origin, components: origin, mapping: origin,
      interactions: origin, characteristics: origin, handoff: 'DETERMINISTIC_TRANSFORMATION', review_decision: 'HUMAN_DECISION',
      advisory_llm_review: llmReview ? 'LLM_PROPOSAL_NOT_A_DECISION' : 'NOT_RUN',
    },
    advisory_review: llmReview ? {
      status: advisory.status ?? null, model: advisory.model ?? null, gate: object(advisory.loop).gate ?? null,
      iterations: list(object(advisory.loop).iterations).length, findings: list(advisory.findings).length, call_id: advisory.callId ?? null,
    } : null,
    artifacts: { input: parsedInput.data, workflows, model, mapping, interactions, characteristics },
  };
  const text = JSON.stringify(pkg, null, 2);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_PACKAGE_BYTES) throw new HandoffRefused(`The package is ${bytes} bytes; the limit is ${MAX_PACKAGE_BYTES}.`);

  const inbox = join(dir, 'inbox');
  mkdirSync(inbox, { recursive: true });
  const file = join(inbox, `${handoffId}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, text, 'utf8');
  renameSync(temp, file);
  const record: HandoffRecord = {
    handoffId, revision, reviewId: review.id, packageSha256: sha256(canonicalJson(pkg)), bytes, file,
    sentAt: now.toISOString(), artefactPath: `11-quantum-handoff/rev-${revision}/${handoffId}.json`,
  };
  await run.write([
    { path: record.artefactPath, kind: 'json', value: pkg },
    { path: '11-quantum-handoff/latest.json', kind: 'json', value: record },
  ]);
  return record;
}

// ------------------------------------------------------------------ receipts written by Quantum

const STAGE = z.enum(['IMPORTED', 'REVIEWED', 'OPTIMIZED', 'REJECTED', 'ROUND_STARTED']);
const ROUND = z.number().int().min(1).max(50);

const ReceiptEvent = z.object({
  stage: STAGE,
  at: z.string().max(64),
  round: ROUND.nullable().optional(),
}).passthrough();

/** Free text written by an LLM or a reviewer in Studio: longer than `max` is cut and ends in "…", never rejected. */
export function clipped(max: number) {
  return z.string().transform((text) => {
    const chars = Array.from(text);
    return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
  });
}

/** One candidate grouping Quantum returns for the package (ranked frontier first). */
export const QuantumOption = z.object({
  rank: z.number().int().min(1).max(50),
  id: z.string().max(80),
  origin: z.enum(['SOLVER', 'LLM', 'BOTH']),
  pareto: z.boolean(),
  groups: z.array(z.array(z.string().max(80)).max(60)).max(60),
  group_names: z.array(z.array(z.string().max(120)).max(60)).max(60).optional(),
  score: z.number().int(),
  vector: z.object({ sync_cross: z.number().int(), data_split: z.number().int(), async_shared: z.number().int(),
    characteristic_spread: z.number().int(), characteristic_mix: z.number().int() }),
  rationale: clipped(400).nullable().optional(),
  tradeoff: clipped(400).nullable().optional(),
});
export type QuantumOption = z.infer<typeof QuantumOption>;

const Vector = z.object({ sync_cross: z.number().int(), data_split: z.number().int(), async_shared: z.number().int(),
  characteristic_spread: z.number().int(), characteristic_mix: z.number().int() });

const Groups = z.array(z.array(z.string().max(120)).max(60)).max(60);
const Criterion = z.object({ rule_id: z.string().max(40), assessment: clipped(240), evidence_ids: z.array(z.string().max(80)).max(10) });
const CountProposal = z.object({
  llm_count: z.number().int().min(1).max(50), guarded_count: z.number().int().min(1).max(50),
  guard_reason: clipped(400), rationale: clipped(400), checks: z.array(clipped(400)).max(6),
  criteria: z.array(z.unknown()).max(5),
});
const CountOption = z.object({
  option: z.enum(['A', 'B', 'C']), k: z.number().int().min(1).max(50), id: z.string().max(80),
  groups: Groups, group_names: Groups.optional(), score: z.number().int(), vector: Vector,
  sources: z.array(z.string().max(120)).max(8), guard_ok: z.boolean().optional(), tradeoff: clipped(400), llm_rationale: clipped(400).nullable().optional(),
});
const GUARD_PASSED = ['PASSED', 'PASSED_WITH_WARNINGS'] as const;
/** A choice the guard blocked can never be shown as chosen: it fails here and only the selection is dropped. */
const CountSelection = z.object({
  option: z.enum(['A', 'B', 'C']).nullable(), modified: z.boolean(), groups: Groups, k: z.number().int().min(1).max(50),
  score: z.number().int(), vector: Vector, guard_status: z.enum(GUARD_PASSED),
  guard_warnings: z.array(clipped(400)).max(60), actor: z.string().max(100), rationale: clipped(1000),
  recorded_at: z.string().max(64), state: z.enum(['CONFIRMED', 'STALE']),
  recheck_status: z.enum(['PASSED', 'PASSED_WITH_WARNINGS', 'BLOCKED']).optional(), recheck_findings: z.array(clipped(400)).max(8).optional(),
});
const CountShell = z.object({
  model: z.string().max(80).optional(),
  proposals: z.array(z.unknown()).max(4),
  options: z.array(z.unknown()).max(3),
  selection: z.unknown().optional(),
}).passthrough();

export interface QuantumCount extends Record<string, unknown> {
  model?: string;
  proposals: (Omit<z.infer<typeof CountProposal>, 'criteria'> & { criteria: z.infer<typeof Criterion>[] })[];
  options: z.infer<typeof CountOption>[];
  selection?: z.infer<typeof CountSelection>;
  /** What was in the receipt but could not be read, one line each, for the UI to show; absent when nothing was dropped. */
  dropped?: string[];
}

const where = (error: z.ZodError) => error.issues[0]?.path.join('.') || 'top level';

/** Keeps the items that parse; each one that does not becomes a line in `dropped`. */
function readable<T>(items: unknown[], schema: z.ZodType<T>, label: (index: number) => string, dropped: string[]): T[] {
  return items.flatMap((item, index) => {
    const parsed = schema.safeParse(item);
    if (parsed.success) return [parsed.data];
    dropped.push(`${label(index)} has an unexpected shape at ${where(parsed.error)}; not shown.`);
    return [];
  });
}

/** Studio step 6a: the LLM proposes 2–4 quantum counts on the Chapter 4 rules, a guard caps each against the SYNC
 *  clusters, code keeps three options, the reviewer picks one (optionally edited) after the guard re-verified it.
 *  Read item by item: a malformed proposal, option, criterion or selection is dropped alone and listed in `dropped`;
 *  only a count whose outer shape is wrong is replaced by an empty one that says so. */
export function readQuantumCount(raw: unknown): QuantumCount | undefined {
  if (raw === undefined || raw === null) return undefined;
  const shell = CountShell.safeParse(raw);
  if (!shell.success) return { proposals: [], options: [], dropped: [`The quantum count has an unexpected shape at ${where(shell.error)}; not shown.`] };
  const dropped: string[] = [];
  const { selection: rawSelection, dropped: _fromStudio, ...rest } = shell.data;
  const proposals = readable(shell.data.proposals, CountProposal, (i) => `LLM proposal ${i + 1}`, dropped)
    .map((proposal) => ({ ...proposal, criteria: readable(proposal.criteria, Criterion, (i) => `Criterion ${i + 1} of proposal k=${proposal.llm_count}`, dropped) }));
  const options = readable(shell.data.options, CountOption, (i) => `Option ${i + 1}`, dropped);
  let selection: z.infer<typeof CountSelection> | undefined;
  if (rawSelection !== undefined && rawSelection !== null) {
    const parsed = CountSelection.safeParse(rawSelection);
    const status = (rawSelection as { guard_status?: unknown }).guard_status;
    if (parsed.success) selection = parsed.data;
    else if (typeof status === 'string' && !(GUARD_PASSED as readonly string[]).includes(status)) {
      dropped.push(`The reviewer's choice was not passed by the guard (${status.slice(0, 40)}); not shown as chosen.`);
    } else dropped.push(`The reviewer's choice has an unexpected shape at ${where(parsed.error)}; not shown.`);
  }
  return { ...rest, proposals, options, ...(selection ? { selection } : {}), ...(dropped.length ? { dropped } : {}) };
}

export const Receipt = z.object({
  handoff_id: z.string().regex(HANDOFF_ID),
  package_sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable().optional(),
  stage: STAGE,
  /** Review round in Quantum: step 6 can loop back to step 2 with the reviewer's feedback. */
  round: ROUND.nullable().optional(),
  updated_at: z.string().max(64),
  events: z.array(ReceiptEvent).max(200),
  review: z.object({ actor: z.string().max(200), decision: z.string().max(80), recorded_at: z.string().max(64),
    approved_quality_count: z.number().int().nonnegative().optional(), deferred_quality_count: z.number().int().nonnegative().optional() }).passthrough().nullable().optional(),
  optimizer: z.object({
    candidates: z.number().int().nonnegative(), feasible_found: z.number().int().nonnegative().nullable().optional(),
    pareto: z.number().int().nonnegative().nullable().optional(), recommended_candidate: z.string().max(80).nullable().optional(),
    search_status: z.string().max(80).nullable().optional(), backend: z.string().max(80).nullable().optional(),
    groups: z.array(z.array(z.string().max(80)).max(60)).max(60).nullable().optional(),
    /** Candidates for the reviewer to choose from; a malformed list is dropped, the rest of the receipt is kept. */
    options: z.array(QuantumOption).max(10).optional().catch(undefined),
    /** Ranked candidates with the leader's exact cost vector: >1 means the leader is only the tie-break. */
    tied_with_leader: z.number().int().nonnegative().optional().catch(undefined),
    /** Quantum count decided in Studio step 6a; read item by item (readQuantumCount), the receipt is always kept. */
    quantum_count: z.unknown().optional().transform(readQuantumCount),
  }).passthrough().nullable().optional(),
}).passthrough();
export type Receipt = z.infer<typeof Receipt>;

export interface QuantumStatus {
  handoff: HandoffRecord | null;
  receipt: Receipt | null;
  /** Set when a receipt file exists but cannot be trusted (too large, not JSON, wrong shape or another package). */
  receiptError: string | null;
  shaMatches: boolean | null;
}

export async function quantumStatus(root: string, run: RunHandle, dir = handoffDir(root)): Promise<QuantumStatus> {
  const handoff = (await run.json<HandoffRecord>('11-quantum-handoff/latest.json')) ?? null;
  if (!handoff || !HANDOFF_ID.test(handoff.handoffId)) return { handoff: null, receipt: null, receiptError: null, shaMatches: null };
  const path = join(dir, 'receipts', `${handoff.handoffId}.json`);
  if (!existsSync(path)) return { handoff, receipt: null, receiptError: null, shaMatches: null };
  try {
    if (statSync(path).size > MAX_RECEIPT_BYTES) return { handoff, receipt: null, receiptError: 'Receipt file is too large.', shaMatches: null };
    const parsed = Receipt.safeParse(JSON.parse(readFileSync(path, 'utf8')));
    if (!parsed.success) return { handoff, receipt: null, receiptError: `Receipt has an unexpected shape: ${parsed.error.issues[0]?.path.join('.') ?? ''}`, shaMatches: null };
    if (parsed.data.handoff_id !== handoff.handoffId) return { handoff, receipt: null, receiptError: 'Receipt belongs to another handoff.', shaMatches: null };
    const sha = parsed.data.package_sha256 ?? null;
    return { handoff, receipt: parsed.data, receiptError: null, shaMatches: sha === null ? null : sha === handoff.packageSha256 };
  } catch {
    return { handoff, receipt: null, receiptError: 'Receipt is not valid JSON.', shaMatches: null };
  }
}
