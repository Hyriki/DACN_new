import type { Concern, InteractionsOutput } from '../../api/types';
import { Loading } from '../../layout/Page';
import { StepPage } from '../../layout/StepPage';
import { label } from '../../pipeline/format';
import { DependencyTable } from '../../records/DependencyTable';
import { ScenarioTable } from '../../records/ScenarioTable';
import { NONE, ROW } from '../../records/table';
import { useComponentsAt, useFile } from '../../run/files';
import { cx, Empty, Ids, Tabs, TAG } from '../../ui';
import { LoopNotRun, useLoopRevision, type LoopScreenProps } from '../loop-revision';

const STEP = '5-interactions';

/** Step 5 on one revision: dependencies between components, scenario walkthroughs, concerns. */
export function InteractionsScreen({ rev: asked }: LoopScreenProps) {
  const { rev, picker } = useLoopRevision(STEP, asked);
  const out = useFile<InteractionsOutput>(rev === undefined ? null : `${STEP}/rev-${rev}/output.json`);
  const comps = useComponentsAt(rev ?? 0);
  if (rev === undefined) return <LoopNotRun step={STEP} />;
  if (out === undefined) return <StepPage step={STEP} rev={rev} right={picker} title="Interactions"><Loading /></StepPage>;
  if (out === null) return <StepPage step={STEP} rev={rev} right={picker} title="Bước 5 không chạy trên revision này"><Empty>Không có output.</Empty></StepPage>;

  const names = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const count = (status: string) => out.scenarios.filter((x) => x.status === status).length;
  return (
    <StepPage step={STEP} rev={rev} right={picker} title={`${out.relationships.length} dependency, ${out.scenarios.length} scenario`}
      lead={`Bên cần phụ thuộc bên cung cấp, mỗi dependency có capability và source. Walkthrough: ${count('covered')} scenario cover đủ, ${count('partial')} một phần, ${count('not_covered')} chưa cover; còn ${out.concerns.length} concern về responsibility.`}>
      <Tabs tabs={[
        { id: 'deps', label: 'Dependencies', count: out.relationships.length, content: <DependencyTable relationships={out.relationships} names={names} /> },
        { id: 'scenarios', label: 'Scenarios', count: out.scenarios.length, content: <ScenarioTable scenarios={out.scenarios} /> },
        { id: 'concerns', label: 'Concerns', count: out.concerns.length, content: <ConcernList concerns={out.concerns} names={names} /> },
      ]} />
    </StepPage>
  );
}

function ConcernList({ concerns, names }: { concerns: Concern[]; names: Map<string, string> }) {
  if (concerns.length === 0) return <p className={NONE}>Không có concern.</p>;
  return (
    <ul className="m-0 list-none p-0">
      {concerns.map((c) => (
        <li key={c.id} className={cx(ROW, 'grid-cols-[56px_minmax(0,1fr)_minmax(0,auto)]')}>
          <span className="font-mono text-tag font-medium text-wait">{c.id}</span>
          <span><span className={cx(TAG, 'mr-2 uppercase')}>{label(c.kind)}</span>{c.description}</span>
          <Ids ids={c.componentIds} names={names} />
        </li>
      ))}
    </ul>
  );
}
