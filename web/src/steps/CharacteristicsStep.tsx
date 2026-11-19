import type { CharacteristicsOutput, WorkflowAnalysis } from '../api';
import { useComponentsAt, useFile } from '../context';
import { label } from '../meta';
import { Card, CountStrip, countBy, cx, DISPLAY, Empty, Ids, Lamp, Lead, Loading, Pill, Reqs, tone } from '../ui';
import { StepPage } from './StepPage';

export function CharacteristicsStep({ rev }: { rev: number }) {
  const out = useFile<CharacteristicsOutput>(`6-characteristics/rev-${rev}/output.json`);
  const a = useFile<WorkflowAnalysis>('2-workflows/output.json');
  const comps = useComponentsAt(rev);
  if (out === undefined) return <StepPage step="6-characteristics" rev={rev}><Loading /></StepPage>;
  if (out === null) return <StepPage step="6-characteristics" rev={rev}><Empty>Bước 6 chưa chạy trên revision {rev}.</Empty></StepPage>;
  const name = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const opName = new Map((a?.operations ?? []).map((o) => [o.id, o.name]));
  const arch = out.characteristics.filter((c) => c.architectural).length;

  return (
    <StepPage step="6-characteristics" rev={rev}>
      <CountStrip items={[
        { label: 'ảnh hưởng kiến trúc', value: arch, t: 'ok' },
        { label: 'không đổi ranh giới', value: out.characteristics.length - arch },
        ...countBy(out.characteristics, (c) => c.quality).map(([q, n]) => ({ label: label(q), value: n, t: tone('quality', q) })),
      ]} />

      {out.proposals.length > 0 && (
        <Card title={`Đề xuất split · ${out.proposals.length}`} sub="Bước 6 chỉ đề xuất; bước 7 quyết định và áp patch.">
          <div className="grid gap-3">
            {out.proposals.map((p) => (
              <article key={p.id} className="grid gap-2 rounded-md border-2 border-ink bg-plate-2 px-4 py-3.5 text-sm">
                <header className="flex flex-wrap items-center gap-1.5">
                  <code className="font-mono font-bold">{p.id}</code>
                  <span>Tách khỏi <b>{name.get(p.componentId) ?? p.componentId}</b>{p.targetComponentId ? <> sang <b>{name.get(p.targetComponentId) ?? p.targetComponentId}</b></> : ' sang component mới'}</span>
                </header>
                <Ids ids={p.operationIds} names={opName} kind="op" />
                <p><Lead>Lý do</Lead>{p.reason}</p>
                <p><Lead>Lợi ích</Lead>{p.benefit}</p>
                {p.tradeoffs.length > 0 && <div><Lead>Trade-off</Lead><ul className="mt-1 list-disc pl-[18px]">{p.tradeoffs.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
              </article>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(390px,100%),1fr))]">
        {out.characteristics.map((c) => (
          <article key={c.id} className={cx('grid content-start gap-2 rounded-lg bg-plate p-[18px]', c.architectural ? 'border-2 border-ink' : 'border border-line')}>
            <header className="flex flex-wrap items-center gap-1.5">
              <code className="font-mono text-sm font-bold">{c.id}</code>
              <Pill t={tone('quality', c.quality)}>{label(c.quality)}</Pill>
              {c.priority && <Pill t={tone('priority', c.priority)}>{c.priority}</Pill>}
              <span className={cx('ml-auto inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-widest', c.architectural ? 'text-ink' : 'text-muted')}>
                <Lamp color={c.architectural ? 'yellow' : 'off'} className="size-2.5" />{c.architectural ? 'Architectural' : 'Không đổi ranh giới'}
              </span>
            </header>
            <h4 className={cx(DISPLAY, 'text-xl')}>{c.name}</h4>
            <p className="text-[13.5px]"><Lead>Mục tiêu</Lead>{c.goal}</p>
            <p className="text-[13.5px]"><Lead>Tác động</Lead>{c.effect}</p>
            {c.verification && <p className="text-[13.5px] text-muted"><Lead>Kiểm chứng</Lead>{c.verification}</p>}
            {c.question && <p className="text-[13.5px] text-warn"><Lead>Câu hỏi</Lead>{c.question}</p>}
            <footer className="flex flex-wrap gap-1.5 border-t-2 border-dashed border-line pt-2"><Ids ids={c.componentIds} names={name} kind="comp" /><Reqs ids={c.sourceRequirementIds} max={4} /></footer>
          </article>
        ))}
      </div>
    </StepPage>
  );
}
