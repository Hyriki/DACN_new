import { quantumProgress, substepState } from '../../pipeline/quantum';
import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from '../../pipeline/stages';
import type { QuantumStatus, RunDetail } from '../../api/types';
import { SubstepGroup, SubstepTab } from '../../layout/Substeps';
import { Segments } from '../../ui';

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
      <nav aria-label="Stage 4.5 steps" className="grid gap-x-1.5 gap-y-2.5 xl:grid-cols-[5fr_4fr]">
        {PHASES.map(({ phase, label }) => (
          <SubstepGroup key={phase} label={label} cols={phase === 'review' ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'}>
            {QUANTUM_SUBSTEPS.filter((item) => item.phase === phase).map((item) => {
              const { state, sub } = substepState(item.key, progress);
              return <SubstepTab key={item.key} mark={`${item.mark} / ${QUANTUM_SUBSTEPS.length}`} name={item.name} sub={sub} state={state}
                current={item.key === current} onOpen={() => onStep(item.view)} />;
            })}
          </SubstepGroup>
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
