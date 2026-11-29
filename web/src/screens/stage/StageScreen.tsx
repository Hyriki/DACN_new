import { Scroll } from '../../layout/Page';
import { stageOf, STAGES } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Button, Cells, Lock, PageHead } from '../../ui';
import { OutputViews } from './OutputViews';
import { Readiness } from './Readiness';

// A stage of the journey that is not released yet (report 4.4-4.8). Nothing is drawn: the screen
// says what the stage takes and hands over (report Table 4.1), what this run already has for it,
// and keeps the place where its diagram will sit.

const DEPLOYMENT = 'Cùng khung với component diagram: artifact, execution environment, vị trí đặt và đường giao tiếp, kèm link về component model.';

export function StageScreen({ sec }: { sec: string }) {
  const { detail, go } = useRun();
  const stage = stageOf(sec)!;
  const before = STAGES.filter((s) => !s.released && s.sec < sec);
  const final = sec === STAGES.at(-1)!.sec;
  const hasModel = detail.model !== null;
  const distance = before.length === 0 ? 'stage kế tiếp'
    : `${before.length} stage: ${before[0]!.sec}${before.length > 1 ? ` → ${before.at(-1)!.sec}` : ''}`;

  return (
    <Scroll fill className="lg:grid-cols-[minmax(0,1fr)_348px] lg:gap-x-6">
      <div className="flex min-w-0 flex-col gap-3">
        <PageHead tag={`Stage ${stage.sec} · ${stage.name} · report ${stage.sec}`} title={stage.diagram ?? stage.short} right={<NotReleased />} />

        <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-2.5 rounded-[3px] border-2 border-dashed border-rule bg-sheet/60 bg-hatch p-5 text-center">
          <Lock className="size-11 text-lock" />
          <p className="m-0 text-head font-semibold tracking-[-0.015em]">
            {stage.diagram ? `${stage.diagram} sẽ được vẽ ở đây` : `Kết quả của stage ${stage.sec} sẽ hiện ở đây`}
          </p>
          <p className="m-0 max-w-[60ch] text-ink-2">{final ? DEPLOYMENT : `Stage này nhận: ${stage.input.toLowerCase()}.`}</p>
          <Button variant="accent" onClick={() => go(hasModel ? 'result' : 'overview')}>
            <span aria-hidden>←</span> {hasModel ? 'Về Initial Component Diagram' : 'Về bước đang làm'}
          </Button>
        </div>

        <Cells items={[
          { label: 'INPUT CỦA STAGE', value: stage.input },
          { label: 'OUTPUT', value: stage.output },
          { label: 'CÒN CÁCH', tone: 'muted', value: distance },
        ]} />
      </div>

      <aside aria-label={`Mức sẵn sàng cho stage ${stage.sec}`} className="flex min-w-0 flex-col gap-3.5">
        <Readiness stage={stage} />
        <OutputViews />
      </aside>
    </Scroll>
  );
}

const NotReleased = () => (
  <span className="inline-flex h-[30px] items-center gap-2 rounded-[2px] border-[1.5px] border-dashed border-ink bg-sheet px-3 font-mono text-meta font-medium">
    <Lock />chưa release
  </span>
);
