import { useState } from 'react';
import type { InteractionsOutput } from '../api';
import { useComponentsAt, useFile } from '../context';
import { label } from '../meta';
import { BasisPill, Card, CountStrip, countBy, cx, DISPLAY, Empty, Ids, Lamp, Lead, Loading, Pill, Reqs, StatusPill, Tabs, tone, toneLamp } from '../ui';
import { StepPage } from './StepPage';

type Tab = 'relationships' | 'scenarios' | 'concerns';

export function InteractionsStep({ rev }: { rev: number }) {
  const out = useFile<InteractionsOutput>(`5-interactions/rev-${rev}/output.json`);
  const comps = useComponentsAt(rev);
  const [tab, setTab] = useState<Tab>('relationships');
  if (out === undefined) return <StepPage step="5-interactions" rev={rev}><Loading /></StepPage>;
  if (out === null) return <StepPage step="5-interactions" rev={rev}><Empty>Bước 5 chưa chạy trên revision {rev}.</Empty></StepPage>;
  const name = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const relName = new Map(out.relationships.map((r) => [r.id, `${name.get(r.from) ?? r.from} → ${name.get(r.to) ?? r.to}`]));
  const node = 'min-w-0 max-w-full rounded border-2 border-ink bg-plate px-2.5 py-1.5 font-display text-body font-bold uppercase leading-tight tracking-[0.04em] text-ink';

  return (
    <StepPage step="5-interactions" rev={rev}>
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'relationships', label: 'Dependencies', count: out.relationships.length },
        { key: 'scenarios', label: 'Scenario walkthrough', count: out.scenarios.length },
        { key: 'concerns', label: 'Concerns', count: out.concerns.length },
      ]} />

      {tab === 'relationships' && (
        <Card sub="Mỗi dependency khai một lần: bên cần (from) phụ thuộc bên cung cấp (to). Shared data hay bước liền kề không tự động thành dependency.">
          <div className="grid gap-2.5">
            {out.relationships.map((r) => (
              <article key={r.id} className="grid items-center gap-3 rounded-md border border-line bg-plate-2 px-3.5 py-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)_minmax(0,0.6fr)] xl:gap-5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span className={node}>{name.get(r.from) ?? r.from}</span>
                  {/* The arrow travels with the provider, so a wrapped row still reads "from / → to". */}
                  <span className="flex min-w-0 items-center gap-2">
                    <svg aria-hidden viewBox="0 0 60 12" className="h-3 w-10 flex-none fill-none stroke-ink stroke-[3]"><path d="M0 6h52" /><path d="M48 1l8 5-8 5" /></svg>
                    <span className={node}>{name.get(r.to) ?? r.to}</span>
                  </span>
                </div>
                <div className="grid min-w-0 gap-1 text-body">
                  <p><code className="font-mono text-meta text-muted">{r.id}</code> <b>{r.capability}</b></p>
                  {r.rationale && <p className="text-body text-muted">{r.rationale}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 xl:justify-end"><BasisPill basis={r.basis} /><Reqs ids={r.sourceRequirementIds} max={3} /></div>
              </article>
            ))}
          </div>
        </Card>
      )}

      {tab === 'scenarios' && (
        <>
          <CountStrip items={[
            ...countBy(out.scenarios, (s) => s.status).map(([k, n]) => ({ label: label(k), value: n, t: tone('status', k) })),
            ...countBy(out.scenarios, (s) => s.kind).map(([k, n]) => ({ label: k, value: n })),
          ]} />
          <div className="grid gap-4 lg:grid-cols-2">
            {out.scenarios.map((s) => (
              <article key={s.id} className="relative grid content-start gap-2.5 rounded-lg border border-line bg-plate p-[18px]">
                <Lamp color={toneLamp(tone('status', s.status))} className="absolute right-4 top-[18px] size-3.5" />
                <header className="flex flex-wrap items-center gap-1.5 pr-6">
                  <code className="font-mono text-meta font-bold">{s.id}</code><Pill t={tone('scenario', s.kind)}>{s.kind}</Pill><StatusPill status={s.status} />
                  {s.workflowId && <code className="font-mono text-meta text-muted">{s.workflowId}</code>}
                </header>
                <h4 className={cx(DISPLAY, 'text-subheading')}>{s.name}</h4>
                <p className="text-body">{s.walkthrough}</p>
                {s.uncovered && <p className="rounded-md bg-warn-soft px-3 py-2 text-body text-warn"><Lead>Chưa cover</Lead>{s.uncovered}</p>}
                {s.assumptions.length > 0 && <ul className="list-disc pl-[18px] text-body text-muted">{s.assumptions.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                <footer className="flex flex-wrap gap-1.5 border-t-2 border-dashed border-line pt-2">
                  <Ids ids={s.componentIds} names={name} kind="comp" />
                  {s.relationshipIds.length > 0 && <Ids ids={s.relationshipIds} names={relName} kind="rel" />}
                </footer>
              </article>
            ))}
          </div>
        </>
      )}

      {tab === 'concerns' && (
        out.concerns.length === 0 ? <Empty>Không còn concern nào ở revision này.</Empty> : (
          <div className="grid gap-4 lg:grid-cols-2">
            {out.concerns.map((c) => (
              <article key={c.id} className="grid gap-2.5 rounded-lg border border-l-8 border-line border-l-lamp-red bg-plate p-[18px]">
                <header className="flex flex-wrap items-center gap-1.5"><code className="font-mono text-meta font-bold">{c.id}</code><Pill t="bad">{label(c.kind)}</Pill></header>
                <p className="text-body text-ink-2">{c.description}</p>
                <footer className="flex flex-wrap gap-1.5 border-t-2 border-dashed border-line pt-2">
                  <Ids ids={c.componentIds} names={name} kind="comp" /><Ids ids={c.responsibilityIds} kind="resp" /><Reqs ids={c.sourceRequirementIds} max={4} />
                </footer>
              </article>
            ))}
          </div>
        )
      )}
    </StepPage>
  );
}
