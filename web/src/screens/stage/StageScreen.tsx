import { Scroll } from '../../layout/Page';
import { stageOf, STAGES } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Button, Cells, Lock, PageHead } from '../../ui';
import { OutputViews } from './OutputViews';
import { Readiness } from './Readiness';
import { plural } from '../../pipeline/format';
import { RefinementStageScreen } from './RefinementStageScreen';
import { QuantumStageScreen } from './QuantumStageScreen';

// A stage of the journey that is not released yet (report 4.4-4.8). Nothing is drawn: the screen
// says what the stage takes and hands over (report Table 4.1), what this run already has for it,
// and keeps the place where its diagram will sit.

const DEPLOYMENT = 'Same frame as the component diagram: artifacts, execution environments, placement and communication paths, linked to the component model.';

export function StageScreen({ sec }: { sec: string }) {
  if (sec === '4.4') return <RefinementStageScreen />;
  if (sec === '4.5') return <QuantumStageScreen />;
  return <NotReleasedStageScreen sec={sec} />;
}

function NotReleasedStageScreen({ sec }: { sec: string }) {
  const { detail, go } = useRun();
  const stage = stageOf(sec)!;
  const before = STAGES.filter((s) => !s.released && s.sec < sec);
  const final = sec === STAGES.at(-1)!.sec;
  const hasModel = detail.model !== null;
  const distance = before.length === 0 ? 'next stage'
    : `${plural(before.length, 'stage')}: ${before[0]!.sec}${before.length > 1 ? ` → ${before.at(-1)!.sec}` : ''}`;

  return (
    <Scroll fill className="lg:grid-cols-[minmax(0,1fr)_348px] lg:gap-x-6">
      <div className="flex min-w-0 flex-col gap-3">
        <PageHead tag={`Stage ${stage.sec} · ${stage.name} · report ${stage.sec}`} title={stage.diagram ?? stage.short} right={<NotReleased />} />

        <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-2.5 rounded-[3px] border-2 border-dashed border-rule bg-sheet/60 bg-hatch p-5 text-center">
          <Lock className="size-11 text-lock" />
          <p className="m-0 text-head font-semibold tracking-[-0.015em]">
            {stage.diagram ? `${stage.diagram} will be drawn here` : `Results of stage ${stage.sec} will appear here`}
          </p>
          <p className="m-0 max-w-[60ch] text-ink-2">{final ? DEPLOYMENT : `This stage takes: ${stage.input.toLowerCase()}.`}</p>
          <Button variant="accent" onClick={() => go(hasModel ? 'result' : 'overview')}>
            <span aria-hidden>←</span> {hasModel ? 'Back to the Initial Component Diagram' : 'Back to the current step'}
          </Button>
        </div>

        <Cells items={[
          { label: 'STAGE INPUT', value: stage.input },
          { label: 'OUTPUT', value: stage.output },
          { label: 'DISTANCE', tone: 'muted', value: distance },
        ]} />
      </div>

      <aside aria-label={`Readiness for stage ${stage.sec}`} className="flex min-w-0 flex-col gap-3.5">
        <Readiness stage={stage} />
        <OutputViews />
      </aside>
    </Scroll>
  );
}

const NotReleased = () => (
  <span className="inline-flex h-[30px] items-center gap-2 rounded-[2px] border-[1.5px] border-dashed border-ink bg-sheet px-3 font-mono text-meta font-medium">
    <Lock />not released
  </span>
);
