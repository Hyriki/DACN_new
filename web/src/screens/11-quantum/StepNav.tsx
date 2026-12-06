import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from '../../pipeline/stages';
import { Button } from '../../ui';

interface Props {
  current: QuantumSubstepKey;
  /** The current round is recorded: the decision steps are open. */
  recorded: boolean;
  onStep: (view: string) => void;
}

/** Previous and next step of stage 4.5, under every step; the decision steps wait for the round to be recorded. */
export function StepNav({ current, recorded, onStep }: Props) {
  const i = QUANTUM_SUBSTEPS.findIndex((s) => s.key === current);
  const prev = QUANTUM_SUBSTEPS[i - 1];
  const next = QUANTUM_SUBSTEPS[i + 1];
  const nextLocked = next?.phase === 'candidates' && !recorded;
  return (
    <nav aria-label="Previous and next step" className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
      {prev ? <Button onClick={() => onStep(prev.view)}>← {prev.mark}. {prev.name}</Button> : <span />}
      {next && (
        <span className="flex items-center gap-2">
          {nextLocked && <span className="text-meta text-muted">Record the round to open the candidates.</span>}
          <Button variant={nextLocked ? undefined : 'accent'} disabled={nextLocked} onClick={() => onStep(next.view)}>{next.mark}. {next.name} →</Button>
        </span>
      )}
    </nav>
  );
}
