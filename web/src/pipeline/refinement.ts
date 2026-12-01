import type { LlmReviewArtifact, RunDetail } from '../api/types';
import type { SubstepState } from './quantum';
import type { RefinementSubstepKey } from './stages';

// Where the current revision stands in stage 4.4, from its records: the advisory LLM review of
// that revision, then the Human Review decision. Each step opens only when the one before allows it.

export interface RefinementProgress {
  revision: number | null;
  llm: LlmReviewArtifact | null;
  decision: 'accept' | 'reject' | null;
}

export function refinementProgress(detail: RunDetail | null): RefinementProgress {
  const model = detail?.model ?? null;
  if (!model) return { revision: null, llm: null, decision: null };
  const llm = detail?.llmReview?.revision === model.revision ? detail.llmReview : null;
  const review = [...(detail?.reviews ?? [])].reverse().find((item) => item.revision === model.revision);
  return { revision: model.revision, llm, decision: review?.decision ?? null };
}

const GATE_SHORT: Record<string, string> = { PASSED: 'gate passed', PASSED_WITH_WARNINGS: 'warnings', FAILED: 'gate failed', NOT_RUN: 'no answer' };

export function refinementState(key: RefinementSubstepKey, p: RefinementProgress): { state: SubstepState; sub: string } {
  if (p.revision === null) return { state: key === 'llm' ? 'idle' : 'locked', sub: 'waiting for model' };
  if (key === 'llm') {
    if (!p.llm) return { state: p.decision ? 'idle' : 'available', sub: p.decision ? 'skipped' : 'run review' };
    if (p.llm.status !== 'PROPOSED') return { state: 'failed', sub: 'model unavailable' };
    return { state: 'done', sub: `${GATE_SHORT[p.llm.loop?.gate ?? 'NOT_RUN'] ?? 'reviewed'} · ${p.llm.findings.length} findings` };
  }
  if (p.decision === 'accept') return { state: 'done', sub: `accepted · rev ${p.revision}` };
  if (p.decision === 'reject') return { state: 'failed', sub: `rejected · rev ${p.revision}` };
  return { state: 'waiting', sub: 'awaiting decision' };
}

/** The step to open when the address names only the stage: the first one not done. */
export function currentRefinementStep(p: RefinementProgress): RefinementSubstepKey {
  return p.llm || p.decision ? 'decision' : 'llm';
}
