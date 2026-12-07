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

const PHASES = [
  { phase: 'review', label: 'Review the round' },
  { phase: 'candidates', label: 'Decide' },
] as const;

/** The nine steps of a round in their two phases, and the rounds so far when there is more than one. */
export function StationStrip({ detail, status, current, viewRound, onStep, onRound }: Props) {
  const progress = quantumProgress(detail, status);
  return (
    <div className="grid gap-2">
      <nav aria-label="Stage 4.5 steps" className="grid gap-1.5 lg:grid-cols-[5fr_4fr]">
        {PHASES.map(({ phase, label }) => (
          <div key={phase} className="grid gap-1">
            <span className="font-mono text-tag text-muted">{label.toUpperCase()}</span>
            <div className={cx('grid gap-1.5', phase === 'review' ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4')}>
              {QUANTUM_SUBSTEPS.filter((item) => item.phase === phase).map((item) => {
                const { state, sub } = substepState(item.key, progress);
                return (
                  <button key={item.key} type="button" disabled={state === 'locked'} aria-current={item.key === current ? 'step' : undefined} onClick={() => onStep(item.view)}
                    className={cx('min-w-0 border px-2.5 py-1.5 text-left', item.key === current ? 'border-accent bg-accent-soft text-accent'
                      : state === 'done' ? 'border-ink bg-sheet text-ink' : state === 'waiting' ? 'border-wait bg-sheet text-wait' : 'border-line bg-sheet text-ink-2')}>
                    <span className="font-mono text-tag">{item.mark} / {QUANTUM_SUBSTEPS.length} {MARK[state]}</span> <b className="block truncate">{item.name}</b>
                    <span className="block truncate text-tag text-muted">{sub}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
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
