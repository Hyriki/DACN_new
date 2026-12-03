import { useEffect } from 'react';
import { api } from '../../api/client';
import { Scroll } from '../../layout/Page';
import { currentRefinementStep, refinementProgress, refinementState } from '../../pipeline/refinement';
import { REFINEMENT_SUBSTEPS, type RefinementSubstepKey } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Button, cx, Empty, PageHead, Sheet, Spinner } from '../../ui';
import { Canvas } from '../8-9-result/Canvas';
import { ReviewCard } from '../8-9-result/ReviewCard';
import { LlmReviewPanel } from './LlmReviewPanel';
import { NotReleased } from './NotReleased';

// Stage 4.4 one step at a time: (1) the advisory LLM review, (2) the Human Review decision.
// The next step's controls appear when the one before has a record; nothing else is on screen.

const MARK = { done: '✓', available: '→', waiting: '…', failed: '✕', idle: '', locked: '🔒' } as const;

export function RefinementStageScreen({ step }: { step?: RefinementSubstepKey }) {
  const { detail, caseName, run, go } = useRun();
  const model = detail.model;
  const progress = refinementProgress(detail);
  const current = step ?? currentRefinementStep(progress);
  const index = REFINEMENT_SUBSTEPS.findIndex((item) => item.key === current);
  const meta = REFINEMENT_SUBSTEPS[index]!;
  // The bare stage address opens the step the run is on, then stays there while the user reads it.
  useEffect(() => {
    if (!step && model) go(REFINEMENT_SUBSTEPS[index]!.view);
  }, [step, model, index, go]);

  if (!model) {
    return <Scroll><Empty>{detail.state === 'running' ? <><Spinner /> Waiting for the component model…</> : 'Run DACN through the component diagram (stage 4.3) first.'}</Empty></Scroll>;
  }

  const steps = (
    <nav aria-label="Stage 4.4 steps" className="grid grid-cols-2 gap-1.5">
      {REFINEMENT_SUBSTEPS.map((item, i) => {
        const { state, sub } = refinementState(item.key, progress);
        return <button key={item.key} type="button" disabled={state === 'locked'} aria-current={item.key === current ? 'step' : undefined} onClick={() => go(item.view)}
          className={cx('border px-3 py-2 text-left', item.key === current ? 'border-accent bg-accent-soft text-accent'
            : state === 'done' ? 'border-ink bg-sheet text-ink' : state === 'failed' ? 'border-bad bg-sheet text-bad' : 'border-line bg-sheet text-ink-2')}>
          <span className="font-mono text-tag">{i + 1} / 2 {MARK[state]}</span> <b>{item.name}</b>
          <span className="block text-meta text-muted">{sub}</span>
        </button>;
      })}
    </nav>
  );

  return (
    <Scroll>
      <PageHead tag={`Stage 4.4 · Refinement · ${index + 1}/2 · rev ${model.revision}`} title={meta.title} right={<NotReleased preview />}
        lead={current === 'llm'
          ? 'The local model reads the requirements and the model; code checks every answer and sends the problems back for another round. Advisory only.'
          : 'Look at the diagram and the model’s findings, then decide. Only an accepted revision can go to Quantum.'} />
      {steps}

      {current === 'llm' && (
        <div className="grid max-w-[920px] gap-3">
          <LlmReviewPanel />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={progress.llm ? 'accent' : 'outline'} onClick={() => go('stage-4.4-decision')}>
              {progress.llm ? 'Next: Human review →' : 'Skip to Human review'}
            </Button>
            {!progress.llm && <span className="text-meta text-muted">The LLM review is optional; the decision is always yours.</span>}
          </div>
        </div>
      )}

      {current === 'decision' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex h-[min(640px,68vh)] min-w-0 flex-col">
            {detail.hasSvg
              ? <Canvas src={api.svgUrl(caseName, run, `${model.revision}-${detail.summary?.rows.length ?? 0}`)} components={model.components} counts={new Map()} focus={null} onFocus={() => undefined} />
              : <Empty>The current model has no rendered diagram.</Empty>}
          </div>
          <aside className="flex min-w-0 flex-col gap-3">
            <Sheet strip={['LLM review', progress.llm ? 'advisory' : 'not run']}>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-meta">
                <span>{progress.llm ? refinementState('llm', progress).sub : 'No LLM review for this revision.'}</span>
                <Button size="sm" variant="quiet" onClick={() => go('stage-4.4-llm')}>{progress.llm ? 'See findings' : 'Run it'}</Button>
              </div>
            </Sheet>
            <ReviewCard />
            {progress.decision === 'accept' && <Button variant="accent" onClick={() => go('stage-4.5-handoff')}>Next: 4.5 send to Quantum →</Button>}
            {progress.decision === 'reject' && <p className="m-0 text-meta text-bad">Rejected: revise in DACN (new run or answers), then review the new revision.</p>}
          </aside>
        </div>
      )}
    </Scroll>
  );
}
