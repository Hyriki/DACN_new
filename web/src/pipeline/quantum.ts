import type { QuantumStatus, RunDetail } from '../api/types';
import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from './stages';

// Where the current revision stands in stage 4.5: the Human Review of the run detail (4.5 opens only on an
// accepted revision) and GET .../quantum (rounds, selection, recheck), which the run detail does not carry.
// Each round is a review (stations 1–5) and then its candidates and selection (stations 6–9); feedback opens the next round.

export interface QuantumProgress {
  hasModel: boolean;
  accepted: boolean;
  rejectedInDacn: boolean;
  /** GET .../quantum has answered for this revision. */
  loaded: boolean;
  round: number;
  /** The current round's review is recorded (its candidates exist). */
  recorded: boolean;
  /** The current round asked the LLM for a quantum count / for user interfaces and stores. */
  counted: boolean;
  described: boolean;
  /** The confirmed selection against the latest recorded round; null without a selection. */
  selection: 'CURRENT' | 'STALE' | null;
}

export function quantumProgress(detail: RunDetail | null, status: QuantumStatus | null | undefined): QuantumProgress {
  const model = detail?.model ?? null;
  const review = model ? [...(detail?.reviews ?? [])].reverse().find((item) => item.revision === model.revision) : undefined;
  const loaded = !!status && !!model && status.revision === model.revision && status.accepted;
  const round = loaded ? status.currentRound : 1;
  const current = loaded ? status.rounds.find((r) => r.round === round) : undefined;
  return {
    hasModel: !!model,
    accepted: review?.decision === 'accept',
    rejectedInDacn: review?.decision === 'reject',
    loaded,
    round,
    recorded: !!current?.review,
    counted: !!current?.count,
    described: !!current?.surfaces,
    selection: loaded && status.selection ? status.recheck?.status ?? null : null,
  };
}

export type SubstepState = 'done' | 'available' | 'waiting' | 'failed' | 'idle' | 'locked';

/** The folded 4.5 station: one line for the whole stage. */
export function quantumLine(p: QuantumProgress): { state: SubstepState; sub: string } {
  if (!p.hasModel) return { state: 'idle', sub: 'not started' };
  if (p.rejectedInDacn) return { state: 'failed', sub: 'revision rejected in 4.4' };
  if (!p.accepted) return { state: 'idle', sub: 'after the 4.4 decision' };
  if (p.selection === 'CURRENT') return { state: 'done', sub: 'selection confirmed' };
  if (p.selection === 'STALE') return { state: 'waiting', sub: 'selection stale' };
  if (!p.loaded) return { state: 'available', sub: 'review round 1' };
  return { state: 'available', sub: `round ${p.round} · ${p.recorded ? 'candidates' : 'review'}` };
}

const REVIEW_SUB: Partial<Record<QuantumSubstepKey, string>> = { ranking: 'ranked', modes: 'modes', labels: 'labels', data: 'data rules', review: 'record' };

/** The state of one 4.5 step and the short line under its station. */
export function substepState(key: QuantumSubstepKey, p: QuantumProgress): { state: SubstepState; sub: string } {
  if (!p.accepted) return { state: 'locked', sub: p.rejectedInDacn ? 'revision rejected in 4.4' : 'after the 4.4 decision' };
  const phase = QUANTUM_SUBSTEPS.find((s) => s.key === key)!.phase;
  if (phase === 'review') {
    if (p.recorded) return { state: 'done', sub: `round ${p.round} recorded` };
    return { state: 'available', sub: `round ${p.round} · ${REVIEW_SUB[key]}` };
  }
  if (!p.recorded) return { state: 'idle', sub: 'after recording' };
  if (key === 'count') return p.counted ? { state: 'done', sub: `round ${p.round} · counted` } : { state: 'idle', sub: 'optional · LLM' };
  if (key === 'surfaces') return p.described ? { state: 'done', sub: `round ${p.round} · described` } : { state: 'idle', sub: 'optional · LLM' };
  if (p.selection === 'CURRENT') return { state: 'done', sub: 'selection confirmed' };
  if (p.selection === 'STALE') return { state: 'waiting', sub: 'selection stale' };
  return { state: 'available', sub: key === 'select' ? 'check and confirm' : `round ${p.round} · candidates` };
}

/** The step a bare stage address opens: the first review step until the round is recorded, then the candidates, then the selection. */
export const currentQuantumStep = (p: QuantumProgress): QuantumSubstepKey =>
  (!p.recorded ? 'ranking' : p.selection ? 'select' : 'candidates');
