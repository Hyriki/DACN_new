import type { MappingOutput } from '../api';
import { useFile, useRun } from '../context';
import { fmtMs, fmtNum, STOP_LABEL } from '../meta';
import { Button, cx, DISPLAY, StateBadge } from '../ui';

// The opening statement, after the reference's hero: one headline made of the run's own numbers on
// the left, what the system is and where the run stands on the right.

export function Hero({ onPick }: { onPick: (id: string) => void }) {
  const { detail, input, caseName } = useRun();
  const map = useFile<MappingOutput>(detail.summary?.rows.some((r) => r.step === '4-mapping') ? '4-mapping/output.json' : null);
  const rows = detail.summary?.rows ?? [];
  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
  const req = input ? input.functional_requirements.length + input.non_functional_requirements.length + input.constraints.length : null;
  const comps = detail.model?.components.length;

  const headline = comps !== undefined
    ? <>{req} requirement thành {comps} component.</>
    : detail.state === 'awaiting_answers' ? <>{req} requirement chờ BA trả lời.</>
    : detail.state === 'running' ? <>{req ?? '…'} requirement đang chạy qua pipeline.</>
    : <>{req ?? '…'} requirement, chưa có model.</>;

  return (
    <section className="grid items-start gap-10 pb-14 pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:pt-20">
      <h1 className={cx(DISPLAY, 'text-[clamp(3rem,7vw,6rem)] leading-[0.95] text-ink')}>{headline}</h1>
      <div className="grid gap-5 lg:pt-3">
        <p className="text-lead text-ink-2">
          <b className="text-ink">{input?.title ?? caseName}.</b> {input?.context}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={detail.state} />
          {detail.model && <span className="font-mono text-meta text-ink-2">rev {detail.model.revision} · {STOP_LABEL[detail.model.stopped] ?? detail.model.stopped}</span>}
        </div>
        <p className="font-mono text-meta text-muted">
          {total.calls} LLM call · {fmtNum(total.tokens)} token · {fmtMs(total.ms)}
          {map ? ` · coverage ${map.coverage.mapped}/${map.coverage.targets}` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {detail.hasSvg && <Button variant="primary" onClick={() => onPick('8-render')}>Xem diagram</Button>}
          {detail.state === 'awaiting_answers' && <Button variant="primary" onClick={() => onPick('1-clarify')}>Trả lời câu hỏi</Button>}
          <code className="rounded-[3px] bg-enamel px-3 py-2 font-mono text-meta text-enamel-plate">
            <span className="text-lamp-yellow">pnpm run-case</span> {caseName}
          </code>
        </div>
      </div>
    </section>
  );
}
