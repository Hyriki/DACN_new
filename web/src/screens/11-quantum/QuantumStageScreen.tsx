import { useEffect, useMemo, useState } from 'react';
import { Loading, Scroll } from '../../layout/Page';
import { currentQuantumStep, quantumProgress } from '../../pipeline/quantum';
import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import type { QuantumData } from '../../run/quantum';
import { Button, Empty, NotReleased, PageHead, Spinner } from '../../ui';
import { CandidatesView } from './CandidatesView';
import { ReviewView } from './ReviewView';
import { StationStrip } from './StationStrip';
import { useQuantum } from './useQuantum';

// Stage 4.5, a preview: quantum identification on the accepted revision (ADR 0006), one step at a time.
// (1) Review: steps 2–5 of the round on DACN's prefill, recorded with who and why; the solver runs at once.
// (2) Candidates: step 6, the solver's candidates, the two optional LLM calls, the guarded selection, and
// feedback that opens the next round. Earlier rounds can be looked at, read-only.

export function QuantumStageScreen({ step, quantum }: { step?: QuantumSubstepKey; quantum: QuantumData }) {
  const { detail, go } = useRun();
  const q = useQuantum(quantum);
  const { status, loadError } = quantum;
  const progress = quantumProgress(detail, status);
  const current = step ?? currentQuantumStep(progress);
  const meta = QUANTUM_SUBSTEPS.find((item) => item.key === current)!;
  const currentRound = status?.currentRound ?? 1;
  const [viewRound, setViewRound] = useState(currentRound);
  // A new round (or another run) shows the current round again.
  useEffect(() => setViewRound(currentRound), [currentRound]);
  // The bare stage address opens the step the round is on, then stays there while the user reads it.
  useEffect(() => {
    if (!step && progress.loaded) go(QUANTUM_SUBSTEPS.find((item) => item.key === current)!.view);
  }, [step, progress.loaded, current, go]);
  const names = useMemo(() => new Map([...(status?.proposal?.components ?? []), ...(status?.proposal?.externalSystems ?? []),
    ...(status?.rounds.flatMap((r) => r.review?.state.components ?? []) ?? [])].map((c) => [c.id, c.name])), [status]);

  const head = (
    <PageHead tag={`Stage 4.5 · Quantum${status?.revision != null ? ` · rev ${status.revision}` : ''}${progress.loaded ? ` · round ${viewRound}` : ''}`}
      title={meta.title}
      right={<><NotReleased preview /><Button onClick={() => go('stage-4.4-decision')}>← 4.4 Review</Button>
        {progress.selection === 'CURRENT' && <Button variant="accent" onClick={() => go('stage-4.6')}>4.6 Style →</Button>}</>}
      lead={current === 'review'
        ? 'Confirm or change what DACN proposes: interaction modes, ISO 25010 characteristics, shared data and keep-apart pairs. Recording the round runs the solver.'
        : 'Compare the solver’s candidates, optionally ask the LLM for partitions and quantum counts, then check a partition with the guard and confirm it.'} />
  );

  if (!detail.model) {
    return <Scroll>{head}<Empty>{detail.state === 'running' ? <><Spinner /> Waiting for the component model…</> : 'Run DACN through the component diagram (stage 4.3) first.'}</Empty></Scroll>;
  }
  if (loadError && !status) return <Scroll>{head}<p role="alert" className="m-0 text-bad">Could not load stage 4.5: {loadError}</p></Scroll>;
  if (!status) return <Scroll>{head}<Loading /></Scroll>;
  if (!status.accepted) {
    return (
      <Scroll>{head}
        <Empty>
          <span className="grid justify-items-center gap-2.5">
            <span>{status.reason ?? `Accept revision ${detail.model.revision} in stage 4.4 first.`}</span>
            <Button variant="accent" onClick={() => go('stage-4.4-decision')}>Go to 4.4 Human review →</Button>
          </span>
        </Empty>
      </Scroll>
    );
  }
  const round = status.rounds.find((r) => r.round === viewRound) ?? status.rounds.at(-1);

  return (
    <Scroll>
      {head}
      <StationStrip detail={detail} status={status} current={current} viewRound={viewRound} onStep={go} onRound={setViewRound} />
      {round?.feedback && current === 'candidates' && <p className="m-0 border-l-2 border-accent pl-2 text-meta text-ink-2">Round {round.round} started from the feedback: {round.feedback}</p>}
      {!round ? <Empty>{status.reason ?? 'No round yet.'}</Empty>
        : current === 'review'
          ? <ReviewView status={status} round={round} names={names} q={q} onRecorded={() => go('stage-4.5-candidates')} />
          : <CandidatesView status={status} round={round} names={names} q={q} onReview={() => go('stage-4.5-review')} onStyle={() => go('stage-4.6')} />}
    </Scroll>
  );
}
