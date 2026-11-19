import { useState } from 'react';
import type { WorkflowAnalysis } from '../api';
import { useFile } from '../context';
import { BasisPill, Card, cx, DISPLAY, Empty, Ids, LABEL, Loading, Pill, Reqs, Tabs } from '../ui';
import { StepPage } from './StepPage';

type Tab = 'workflows' | 'operations' | 'data' | 'rules';

const TH = 'sticky top-0 whitespace-nowrap bg-enamel px-2.5 py-2 text-left font-display text-meta font-bold uppercase tracking-[0.12em] text-relay-ink first:rounded-l last:rounded-r';
const TD = 'border-b border-line-2 px-2.5 py-3 align-top';

export function WorkflowsStep() {
  const a = useFile<WorkflowAnalysis>('2-workflows/output.json');
  const [tab, setTab] = useState<Tab>('workflows');
  if (a === undefined) return <StepPage step="2-workflows"><Loading /></StepPage>;
  if (a === null) return <StepPage step="2-workflows"><Empty>Bước 2 chưa chạy trong run này.</Empty></StepPage>;

  const dataName = new Map(a.data.map((d) => [d.id, d.name]));
  const opName = new Map(a.operations.map((o) => [o.id, o.name]));

  return (
    <StepPage step="2-workflows">
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'workflows', label: 'Workflows', count: a.workflows.length },
        { key: 'operations', label: 'Operations', count: a.operations.length },
        { key: 'data', label: 'Data', count: a.data.length },
        { key: 'rules', label: 'Business rules', count: a.rules.length },
      ]} />

      {tab === 'workflows' && (
        <div className="gap-[18px] lg:columns-2">
          {a.workflows.map((w) => (
            <Card key={w.id} className="mb-[18px] break-inside-avoid last:mb-0" title={<><code className="font-mono text-body text-muted">{w.id}</code> {w.name}</>} sub={<Reqs sources={w.sources} max={6} />}>
              <ol className="mb-3.5 grid">
                {w.steps.map((s, i) => (
                  <li key={i} className="relative pb-3.5 pl-11 text-body text-ink-2 last:pb-2">
                    <span className="absolute left-0 top-[-2px] grid size-7 place-items-center rounded-full border-[3px] border-ph-analysis bg-enamel font-display text-meta font-bold text-white">{i + 1}</span>
                    {i < w.steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-3 top-7 w-1 bg-ink" />}
                    {s}
                  </li>
                ))}
              </ol>
              {w.conditions.length > 0 && <Block title="Điều kiện" className="bg-info-soft text-info" items={w.conditions} />}
              {w.exceptions.length > 0 && <Block title="Ngoại lệ" className="bg-bad-soft text-bad" items={w.exceptions} />}
              <div className="mt-1 grid gap-1.5"><span className={LABEL}>Operations</span><Ids ids={w.operationIds} names={opName} kind="op" /></div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'operations' && (
        <Card>
          <div className="-m-1 overflow-x-auto p-1">
            <table className="w-full border-collapse text-body">
              <thead><tr>{['ID', 'Operation', 'Actor', 'Đọc', 'Ghi', 'Rules', 'Basis', 'Nguồn'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
              <tbody>
                {a.operations.map((o) => (
                  <tr key={o.id} className="hover:bg-plate-2">
                    <td className={TD}><code className="font-mono text-meta">{o.id}</code></td>
                    <td className={cx(TD, 'font-bold')}>{o.name}</td>
                    <td className={TD}><span className="flex flex-wrap gap-1">{o.actors.map((x) => <Pill key={x} t="ink">{x}</Pill>)}</span></td>
                    <td className={TD}><Ids ids={o.reads} names={dataName} kind="data" /></td>
                    <td className={TD}><Ids ids={o.writes} names={dataName} kind="data-w" /></td>
                    <td className={TD}><Ids ids={o.ruleIds} kind="rule" /></td>
                    <td className={TD}><BasisPill basis={o.basis} /></td>
                    <td className={TD}><Reqs sources={o.sources} max={3} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'data' && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {a.data.map((d) => (
            <div key={d.id} className="grid gap-2 rounded-md border border-line bg-plate p-3.5">
              <header className="flex items-baseline gap-2"><code className="font-mono text-meta font-bold text-info">{d.id}</code><b className={cx(DISPLAY, 'text-lead')}>{d.name}</b></header>
              <div className="flex flex-wrap items-baseline gap-1.5"><span className={LABEL}>Ghi bởi</span><Ids ids={d.writtenBy} names={opName} kind="op" /></div>
              <div className="flex flex-wrap items-baseline gap-1.5"><span className={LABEL}>Đọc bởi</span><Ids ids={d.readBy} names={opName} kind="op" /></div>
            </div>
          ))}
        </div>
      )}

      {tab === 'rules' && (
        <Card>
          <ul>
            {a.rules.map((r) => (
              <li key={r.id} className="grid gap-3 border-b border-line-2 px-0.5 py-3 text-body sm:grid-cols-[60px_minmax(0,1fr)_auto] sm:items-start">
                <code className="font-mono text-meta font-bold text-warn">{r.id}</code><span>{r.text}</span><Ids ids={r.operationIds} kind="op" />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </StepPage>
  );
}

function Block({ title, items, className }: { title: string; items: string[]; className: string }) {
  return (
    <div className={cx('mb-2 rounded-md px-3 py-2.5 text-body', className)}>
      <h5 className="mb-1 font-display text-meta font-bold uppercase tracking-[0.14em]">{title}</h5>
      <ul className="grid list-disc gap-1 pl-4 text-ink-2">{items.map((c, i) => <li key={i}>{c}</li>)}</ul>
    </div>
  );
}
