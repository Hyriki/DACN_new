import { quantumProgress, substepState } from '../../pipeline/quantum';
import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from '../../pipeline/stages';
import type { QuantumStatus, RunDetail } from '../../api/types';
import { cx, Segments } from '../../ui';

const MARK = { done: '✓', available: '→', waiting: '…', failed: '✕', idle: '', locked: '🔒' } as const;

interface Props {
  detail: RunDetail;
  status: QuantumStatus;
  current: QuantumSubstepKey;
  viewRound: number;
  onStep: (view: string) => void;
  onRound: (round: number) => void;
}

/** The two steps of a round, and the rounds so far when there is more than one. */
export function StationStrip({ detail, status, current, viewRound, onStep, onRound }: Props) {
  const progress = quantumProgress(detail, status);
  return (
    <div className="grid gap-2">
      <nav aria-label="Stage 4.5 steps" className="grid grid-cols-2 gap-1.5">
        {QUANTUM_SUBSTEPS.map((item, i) => {
          const { state, sub } = substepState(item.key, progress);
          return (
            <button key={item.key} type="button" disabled={state === 'locked'} aria-current={item.key === current ? 'step' : undefined} onClick={() => onStep(item.view)}
              className={cx('border px-3 py-2 text-left', item.key === current ? 'border-accent bg-accent-soft text-accent'
                : state === 'done' ? 'border-ink bg-sheet text-ink' : state === 'waiting' ? 'border-wait bg-sheet text-wait' : 'border-line bg-sheet text-ink-2')}>
              <span className="font-mono text-tag">{i + 1} / 2 {MARK[state]}</span> <b>{item.name}</b>
              <span className="block text-meta text-muted">{sub}</span>
            </button>
          );
        })}
      </nav>
      {status.rounds.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-meta">
          <span className="font-mono text-tag text-muted">ROUND</span>
          <Segments label="Round" value={viewRound} onPick={onRound}
            options={status.rounds.map((r) => ({ id: r.round, text: r.round === status.currentRound ? `${r.round} · current` : String(r.round) }))} />
          {viewRound !== status.currentRound && <span className="text-wait">Looking at round {viewRound}, read-only.</span>}
        </div>
      )}
    </div>
  );
}
