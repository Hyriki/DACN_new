import type { ReactNode } from 'react';
import type { RestructureOutput } from '../api';
import { useComponentsAt, useFile } from '../context';
import { label } from '../meta';
import { Card, CountStrip, countBy, cx, Empty, Ids, Loading, PANEL, Pill, tone } from '../ui';
import { StepPage } from './StepPage';

export function RestructureStep({ rev }: { rev: number }) {
  const out = useFile<RestructureOutput>(`7-restructure/rev-${rev}/output.json`);
  const before = useComponentsAt(rev);
  if (out === undefined) return <StepPage step="7-restructure" rev={rev}><Loading /></StepPage>;
  if (out === null) return <StepPage step="7-restructure" rev={rev}><Empty>Bước 7 không chạy trên revision {rev}: bước 5–6 không để lại issue, hoặc vòng lặp đã dừng.</Empty></StepPage>;

  const name = new Map([...(before ?? []), ...out.model.components].map((c) => [c.id, c.name]));
  const open = new Set(out.openIssueIds);
  const answeredBy = new Map<string, string[]>();
  for (const ch of out.changes) for (const id of ch.issueIds) answeredBy.set(id, [...(answeredBy.get(id) ?? []), ch.id]);
  const n = before?.length ?? 0;
  const delta = out.model.components.length - n;

  return (
    <StepPage step="7-restructure" rev={rev}>
      {/* One line at lg: before, patch, after, then the patch's breakdown filling the last cell. */}
      <section className={cx(PANEL, 'flex flex-wrap items-center gap-4 px-[22px] py-5 lg:grid lg:grid-cols-[auto_auto_auto_minmax(0,1fr)]')}>
        <RevBox label={`Revision ${rev}`} value={before?.length ?? '–'} sub="component" />
        <div className="relative grid min-w-[120px] justify-items-center font-mono text-meta text-lamp-yellow">
          {out.changes.length} patch
          <span aria-hidden className="mt-2 block h-[5px] w-full bg-relay-ink" />
          <span aria-hidden className="absolute -right-1 bottom-[-6px] border-y-8 border-l-[11px] border-y-transparent border-l-relay-ink" />
        </div>
        <RevBox label={`Revision ${out.model.revision}`} value={out.model.components.length} sub={`component (${delta === 0 ? '±0' : delta > 0 ? `+${delta}` : delta}) · ${out.model.relationships.length} dependency`} highlight />
        <div className="relative min-w-0 lg:justify-self-end">
          <CountStrip dark compact items={countBy(out.changes, (c) => c.kind).map(([k, v]) => ({ label: label(k), value: v }))} />
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={`Issue đầu vào · ${out.issues.length}`} sub={`${out.issues.length - open.size} đã có change trả lời, ${open.size} còn mở`}>
          <ul className="grid gap-2">
            {out.issues.map((i) => (
              <li key={i.id} className={cx('grid gap-1.5 rounded-md px-3 py-3 text-body', open.has(i.id) ? 'border-2 border-lamp-red bg-bad-soft' : 'border border-line-2 bg-plate-2')}>
                <header className="flex flex-wrap items-center gap-1.5">
                  <code className="font-mono text-meta font-bold">{i.id}</code><Pill t={tone('source', i.source)}>{i.source}</Pill>
                  {open.has(i.id) ? <Pill t="bad">mở</Pill> : <Ids ids={answeredBy.get(i.id) ?? []} kind="change" />}
                </header>
                <p className="text-ink-2">{i.text}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={`Change log · ${out.changes.length}`} sub="LLM đề xuất patch; code kiểm tham chiếu, cấp ID và áp theo thứ tự.">
          <ol className="grid gap-2">
            {out.changes.map((c) => (
              <li key={c.id} className="grid gap-1.5 rounded-md border border-line-2 bg-plate-2 px-3 py-3 text-body">
                <header className="flex flex-wrap items-center gap-1.5"><code className="font-mono text-meta font-bold">{c.id}</code><Pill t={tone('change', c.kind)}>{label(c.kind)}</Pill><Ids ids={c.subjectIds} names={name} kind="comp" /></header>
                <p className="text-ink-2">{c.reason}</p>
                <footer className="flex items-center gap-1.5 font-display text-meta font-bold uppercase tracking-widest text-muted">trả lời <Ids ids={c.issueIds} kind="issue" /></footer>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {(out.questions?.length ?? 0) > 0 && (
        <Card title={`Câu hỏi cho BA · ${out.questions!.length}`} sub="Thiếu business fact thì quay về bước 1 thay vì đoán (report 4.3.5).">
          <ul className="grid list-disc gap-2 pl-5">{out.questions!.map((q) => <li key={q.issueId}><code className="font-mono text-meta font-bold">{q.issueId}</code> {q.question}</li>)}</ul>
        </Card>
      )}
    </StepPage>
  );
}

function RevBox({ label: l, value, sub, highlight }: { label: string; value: ReactNode; sub: string; highlight?: boolean }) {
  // The new revision takes the loop's phase hue (set by StepPage), not signal yellow.
  return (
    <div className={cx('grid min-w-[140px] justify-items-center rounded border-2 border-enamel px-5 py-3 shadow-[0_0_0_3px_var(--color-relay)]', highlight ? 'bg-(--ph) text-(--ph-on)' : 'bg-enamel-plate text-enamel')}>
      <span className={cx('font-display text-meta font-bold uppercase tracking-[0.14em]', !highlight && 'text-enamel-2')}>{l}</span>
      <b className="font-display text-figure font-bold leading-tight">{value}</b>
      <small className={cx('text-center text-meta', !highlight && 'text-enamel-2')}>{sub}</small>
    </div>
  );
}
