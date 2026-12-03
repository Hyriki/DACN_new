import type { Finding } from '../contracts/finding.js';
import type { DecisionRecord, StyleRecommendation } from '../steps/12-style/contract.js';
import { type Knowledge, loadKnowledge } from '../steps/12-style/knowledge.js';
import { decide, recommendStyles } from '../steps/12-style/step.js';
import type { RunHandle } from '../store/run-store.js';
import { readReviews } from './review-run.js';
import { styleProfile, StyleProfileRefused } from './style-profile.js';

// Stage 4.6 on a run, for the UI: compute the style recommendation of the model's revision, take the
// architect's answers on the review cards (L2-V), and record the architect's decision. Code only, no LLM.
// Artefacts under 12-style/rev-<n>/: profile.json (where the quanta came from, what was left out), input.json,
// review.json, output.json, findings.json, decisions.json (append-only) and recommendations/<hash>.json, the
// recommendation each decision was made on. A new profile starts with no answers; decisions are kept.

export { StyleProfileRefused };

export interface StyleProfileInfo {
  groupsFrom: 'quantum_studio' | 'given';
  groups: string[][];
  notes: string[];
  computedAt: string;
}

export interface StyleStatus {
  /** The model's revision; null when the run has no model yet. */
  revision: number | null;
  /** Whether that revision has a Human Review "accept" (stage 4.4); 4.6 runs only on an accepted revision. */
  accepted: boolean;
  profile: StyleProfileInfo | null;
  input: Record<string, unknown> | null;
  answers: unknown[];
  recommendation: StyleRecommendation | null;
  findings: Finding[];
  decisions: DecisionRecord[];
}

const dirOf = (revision: number) => `12-style/rev-${revision}`;

async function currentRevision(run: RunHandle): Promise<number | null> {
  const model = await run.json<{ revision?: unknown }>('model.json');
  return typeof model?.revision === 'number' ? model.revision : null;
}

async function isAccepted(run: RunHandle, revision: number): Promise<boolean> {
  return [...await readReviews(run)].reverse().find((r) => r.revision === revision)?.decision === 'accept';
}

/** The accepted revision 4.6 works on, or a refusal that says what is missing. */
async function acceptedRevision(run: RunHandle): Promise<number> {
  const revision = await currentRevision(run);
  if (revision === null) throw new StyleProfileRefused('The run has no component model; finish the pipeline first.');
  if (!(await isAccepted(run, revision))) throw new StyleProfileRefused(`Revision ${revision} has no Human Review "accept"; accept it in stage 4.4 first.`);
  return revision;
}

export async function styleStatus(run: RunHandle): Promise<StyleStatus> {
  const revision = await currentRevision(run);
  if (revision === null) return { revision, accepted: false, profile: null, input: null, answers: [], recommendation: null, findings: [], decisions: [] };
  const dir = dirOf(revision);
  const [accepted, profile, input, review, recommendation, findings, decisions] = await Promise.all([
    isAccepted(run, revision), run.json<StyleProfileInfo>(`${dir}/profile.json`), run.json<Record<string, unknown>>(`${dir}/input.json`),
    run.json<{ answers?: unknown[] }>(`${dir}/review.json`), run.json<StyleRecommendation | null>(`${dir}/output.json`),
    run.json<Finding[]>(`${dir}/findings.json`), run.json<DecisionRecord[]>(`${dir}/decisions.json`),
  ]);
  return {
    revision, accepted, profile: profile ?? null, input: input ?? null, answers: review?.answers ?? [],
    recommendation: recommendation ?? null, findings: findings ?? [], decisions: decisions ?? [],
  };
}

async function writeResult(run: RunHandle, revision: number, input: unknown, review: { answers: unknown[] }, k: Knowledge) {
  const result = recommendStyles(input, k, review);
  const dir = dirOf(revision);
  await run.writeJson(`${dir}/review.json`, review);
  await run.writeJson(`${dir}/output.json`, result.recommendation);
  await run.writeJson(`${dir}/findings.json`, result.findings);
  return result;
}

/** A new profile (quanta from Quantum Studio, or `groups` by hand) and its recommendation, with no answers yet. */
export async function computeStyle(root: string, run: RunHandle, groups?: string[][], now = new Date(), k = loadKnowledge()): Promise<StyleStatus> {
  const revision = await acceptedRevision(run);
  const profile = await styleProfile(root, run, groups);
  const info: StyleProfileInfo = { groupsFrom: profile.groupsFrom, groups: profile.groups, notes: profile.notes, computedAt: now.toISOString() };
  await run.writeJson(`${dirOf(revision)}/profile.json`, info);
  await run.writeJson(`${dirOf(revision)}/input.json`, profile.input);
  await writeResult(run, revision, profile.input, { answers: [] }, k);
  return styleStatus(run);
}

/** The architect's answers on the review cards; the recommendation is computed again with them. */
export async function answerStyleCards(run: RunHandle, answers: unknown[], k = loadKnowledge()): Promise<StyleStatus> {
  const revision = await acceptedRevision(run);
  const input = await run.json(`${dirOf(revision)}/input.json`);
  if (!input) throw new StyleProfileRefused('Compute the style recommendation first.');
  await writeResult(run, revision, input, { answers }, k);
  return styleStatus(run);
}

export interface StyleDecisionResult { ok: boolean; record: DecisionRecord | null; findings: Finding[]; status: StyleStatus }

/** Records the architect's decision on the current recommendation; a refused one is not written. */
export async function decideStyle(run: RunHandle, request: unknown, now = new Date()): Promise<StyleDecisionResult> {
  const revision = await acceptedRevision(run);
  const dir = dirOf(revision);
  const recommendation = await run.json<StyleRecommendation | null>(`${dir}/output.json`);
  if (!recommendation) throw new StyleProfileRefused('Compute the style recommendation first.');
  const earlier = (await run.json<DecisionRecord[]>(`${dir}/decisions.json`)) ?? [];
  const result = decide(recommendation, earlier, request, now);
  if (result.ok && result.record) {
    const [input, review] = await Promise.all([run.json(`${dir}/input.json`), run.json(`${dir}/review.json`)]);
    await run.writeJson(`${dir}/recommendations/${result.record.recommendationHash}.json`, { input, review, recommendation });
    await run.writeJson(`${dir}/decisions.json`, result.decisions);
  }
  return { ok: result.ok, record: result.record, findings: result.findings, status: await styleStatus(run) };
}
