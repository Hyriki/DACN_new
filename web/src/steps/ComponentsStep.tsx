import type { Component, WorkflowAnalysis } from '../api';
import { useFile } from '../context';
import { BasisPill, Card, cx, DISPLAY, Empty, Ids, Lead, Loading, Pill, Reqs, StackBar } from '../ui';
import { StepPage } from './StepPage';

export function ComponentsStep() {
  const out = useFile<{ components: Component[] }>('3-components/output.json');
  const a = useFile<WorkflowAnalysis>('2-workflows/output.json');
  if (out === undefined) return <StepPage step="3-components"><Loading /></StepPage>;
  if (out === null) return <StepPage step="3-components"><Empty>Bước 3 chưa chạy trong run này.</Empty></StepPage>;
  const opName = new Map((a?.operations ?? []).map((o) => [o.id, o.name]));
  const resp = out.components.flatMap((c) => c.responsibilities);
  const basis = (b: string) => resp.filter((r) => r.basis === b).length;

  return (
    <StepPage step="3-components">
      <Card sub={`${out.components.length} component, ${resp.length} responsibility; mỗi responsibility mang source requirement và nhãn basis.`}>
        <StackBar parts={[
          { label: 'explicit', value: basis('explicit'), t: 'ok' },
          { label: 'inferred', value: basis('inferred'), t: 'warn' },
          { label: 'unknown', value: basis('unknown'), t: 'bad' },
        ]} />
      </Card>
      <ComponentGrid components={out.components} opName={opName} />
    </StepPage>
  );
}

export function ComponentGrid({ components, opName }: { components: Component[]; opName?: Map<string, string> }) {
  return (
    <div className="grid gap-[18px] [grid-template-columns:repeat(auto-fill,minmax(min(380px,100%),1fr))]">
      {components.map((c) => {
        const external = c.kind === 'external_system';
        return (
          <article key={c.id} className="grid content-start gap-2.5 overflow-hidden rounded-lg border-2 border-ink bg-plate px-[18px] pb-[18px]">
            <header className={cx('-mx-[18px] flex items-center gap-2.5 px-[18px] py-3 text-relay-ink', external ? 'bg-socket' : 'bg-enamel')}>
              <span className="flex-none rounded-[3px] bg-ph-modelling px-2 py-0.5 font-mono text-[12.5px] font-bold text-enamel">{c.id}</span>
              <h4 className={cx(DISPLAY, 'text-[21px] text-white')}>{c.name}</h4>
              {external && <Pill t="neutral" className="ml-auto">external</Pill>}
            </header>
            <p className="text-[15px] text-ink-2">{c.purpose}</p>
            <ul className="grid gap-2">
              {c.responsibilities.map((r) => (
                <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 rounded-md bg-plate-2 px-2.5 py-2 text-[15px]">
                  <span className="pt-0.5 font-mono text-[12.5px] font-semibold text-muted">{r.id}</span>
                  <span>{r.text}</span>
                  <span className="col-start-2 mt-1 flex flex-wrap items-center gap-1.5"><BasisPill basis={r.basis} /><Reqs ids={r.sourceRequirementIds} max={4} /></span>
                </li>
              ))}
            </ul>
            {(c.operationIds?.length ?? 0) > 0 && <Ids ids={c.operationIds!} names={opName} kind="op" />}
            {c.boundaryRationale && <p className="border-t-2 border-dashed border-line pt-2.5 text-[15px] text-muted"><Lead>Ranh giới</Lead>{c.boundaryRationale}</p>}
          </article>
        );
      })}
    </div>
  );
}
