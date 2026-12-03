import type { QuantumStatus, RunDetail } from '../api/types';
import type { QuantumSubstepKey } from './stages';

// Where the current revision stands in stage 4.5, from DACN's own records (review, handoff) and
// Quantum Studio's receipt. Steps 2–6 repeat per round: step 6 loops back to step 2 with the
// reviewer's feedback, so "reviewed" and "optimized" count only events of the current round.

export interface QuantumProgress {
  hasModel: boolean;
  accepted: boolean;
  rejectedInDacn: boolean;
  /** A package of the current revision was put in Quantum's inbox. */
  sent: boolean;
  imported: boolean;
  /** The Quantum review round in progress (1 until the reviewer loops back). */
  round: number;
  reviewed: boolean;
  optimized: boolean;
  /** Quantum refused to load the package. */
  refused: boolean;
  /** The reviewer's feedback that opened the current round, when there is one. */
  feedback: string | null;
  status: QuantumStatus | null;
}

export function quantumProgress(detail: RunDetail | null): QuantumProgress {
  const model = detail?.model ?? null;
  const review = model ? [...(detail?.reviews ?? [])].reverse().find((item) => item.revision === model.revision) : undefined;
  const status = detail?.quantum ?? null;
  const sent = !!model && status?.handoff?.revision === model.revision;
  const events = sent ? status?.receipt?.events ?? [] : [];
  const round = sent ? status?.receipt?.round ?? 1 : 1;
  const inRound = (stage: string) => events.some((event) => event.stage === stage && (event.round ?? 1) === round);
  const opened = [...events].reverse().find((event) => event.stage === 'ROUND_STARTED' && event.round === round);
  return {
    hasModel: !!model,
    accepted: review?.decision === 'accept',
    rejectedInDacn: review?.decision === 'reject',
    sent,
    imported: events.some((event) => event.stage === 'IMPORTED'),
    round,
    reviewed: inRound('REVIEWED'),
    optimized: inRound('OPTIMIZED'),
    refused: sent && status?.receipt?.stage === 'REJECTED',
    feedback: opened?.reason ?? null,
    status,
  };
}

export type SubstepState = 'done' | 'available' | 'waiting' | 'failed' | 'idle' | 'locked';

/** The state of one 4.5 step and the short line under its station. */
export function substepState(key: QuantumSubstepKey, p: QuantumProgress): { state: SubstepState; sub: string } {
  if (!p.accepted) {
    if (key !== 'handoff') return { state: 'locked', sub: 'requires reviewed handoff' };
    return p.rejectedInDacn ? { state: 'failed', sub: 'DACN review rejected' } : { state: p.hasModel ? 'waiting' : 'idle', sub: p.hasModel ? 'awaiting DACN review' : 'waiting for model' };
  }
  if (key === 'handoff') {
    if (p.refused) return { state: 'failed', sub: 'refused by Quantum' };
    return p.sent ? { state: 'done', sub: p.imported ? 'sent · imported' : 'sent · not imported yet' } : { state: 'available', sub: 'send to Quantum' };
  }
  if (!p.sent || !p.imported) return { state: p.sent ? 'waiting' : 'idle', sub: p.sent ? 'waiting for import' : 'after handoff' };
  if (key === 'candidates') {
    const optimizer = p.status?.receipt?.optimizer;
    if (p.optimized) return { state: 'done', sub: optimizer ? `lead ${optimizer.recommended_candidate ?? '–'} · ↻ feedback` : 'candidates ready' };
    return p.reviewed ? { state: 'waiting', sub: 'solver + LLM running' } : { state: 'idle', sub: 'after review' };
  }
  if (p.reviewed) return { state: 'done', sub: `reviewed · round ${p.round}` };
  return { state: 'available', sub: p.round > 1 ? `round ${p.round} · LLM + you` : 'LLM suggests · you decide' };
}
