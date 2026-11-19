import { useState } from 'react';
import type { Component, MappingOutput } from '../api';
import { useFile } from '../context';
import { label } from '../meta';
import { Card, cx, DISPLAY, Empty, Ids, Loading, Req, Segmented, StackBar, StatusPill } from '../ui';
import { StepPage } from './StepPage';

const TH = 'sticky top-0 whitespace-nowrap bg-enamel px-2.5 py-2 text-left font-display text-[13px] font-bold uppercase tracking-[0.12em] text-relay-ink first:rounded-l last:rounded-r';
const TD = 'border-b border-line-2 px-2.5 py-3 align-top';

export function MappingStep() {
  const m = useFile<MappingOutput>('4-mapping/output.json');
  const comps = useFile<{ components: Component[] }>('3-components/output.json');
  const [filter, setFilter] = useState('all');
  if (m === undefined) return <StepPage step="4-mapping"><Loading /></StepPage>;
  if (m === null) return <StepPage step="4-mapping"><Empty>Bước 4 chưa chạy trong run này.</Empty></StepPage>;

  const c = m.coverage;
  const compName = new Map((comps?.components ?? []).map((x) => [x.id, x.name]));
  const respText = new Map((comps?.components ?? []).flatMap((x) => x.responsibilities.map((r) => [r.id, r.text] as const)));
  const statuses = ['all', ...new Set(m.mappings.map((x) => x.status))];
  const rows = m.mappings.filter((x) => filter === 'all' || x.status === filter);
  const pct = c.targets ? Math.round((c.mapped / c.targets) * 100) : 0;

  return (
    <StepPage step="4-mapping">
      <section className="grid items-center gap-7 rounded-lg border-2 border-ink bg-plate px-6 py-[22px] sm:grid-cols-[auto_minmax(0,1fr)]">
        <div className="grid size-[132px] place-items-center rounded-full border-4 border-ink" style={{ background: `conic-gradient(var(--color-lamp-green) ${pct}%, var(--line-2) 0)` }}>
          <span className="grid size-24 place-content-center place-items-center rounded-full bg-relay">
            <b className="font-display text-[34px] font-bold leading-none text-white">{pct}%</b>
            <small className="font-display text-[12.5px] font-bold uppercase tracking-[0.14em] text-lamp-yellow">mapped</small>
          </span>
        </div>
        <div>
          <h3 className={cx(DISPLAY, 'text-[30px]')}>{c.mapped}/{c.targets} requirement đã được map</h3>
          <p className="mt-1 text-[15px] text-muted">Một link hợp lệ chưa đủ để kết luận coverage: trạng thái do LLM đánh giá, con số do code đếm.</p>
          <StackBar parts={[
            { label: 'covered', value: c.covered, t: 'ok' },
            { label: 'partial', value: c.partial, t: 'warn' },
            { label: 'not covered', value: c.notCovered, t: 'bad' },
            { label: 'system-wide', value: c.systemWide, t: 'info' },
            { label: 'unknown', value: c.unknown, t: 'muted' },
          ]} />
        </div>
      </section>

      <Card title="Requirement → responsibility" right={
        <Segmented value={filter} onChange={setFilter}
          options={statuses.map((s) => ({ key: s, label: s === 'all' ? 'tất cả' : label(s), count: s === 'all' ? m.mappings.length : m.mappings.filter((x) => x.status === s).length }))} />
      }>
        <div className="-m-1 overflow-x-auto p-1">
          <table className="w-full border-collapse text-[15px]">
            <thead><tr>{['Requirement', 'Trạng thái', 'Primary responsibility', 'Component', 'Còn thiếu'].map((h) => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} className="hover:bg-plate-2">
                  <td className={TD}><Req id={x.target.requirementId} index={x.target.criterionIndex} /></td>
                  <td className={TD}><StatusPill status={x.status} /></td>
                  <td className={cx(TD, 'min-w-64 text-[15px]')}>
                    {x.primaryResponsibilityIds.length === 0 ? <span className="text-muted">–</span> : x.primaryResponsibilityIds.map((id) => (
                      <div key={id} className="[&+&]:mt-1.5"><code className="font-mono text-[12.5px] text-muted">{id}</code> {respText.get(id) ?? ''}</div>
                    ))}
                  </td>
                  <td className={TD}><Ids ids={x.componentIds} names={compName} kind="comp" /></td>
                  <td className={cx(TD, 'min-w-56 text-[15px] text-muted')}>{x.uncovered ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </StepPage>
  );
}
