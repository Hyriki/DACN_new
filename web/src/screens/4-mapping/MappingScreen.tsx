import type { Component, Coverage, MappingOutput } from '../../api/types';
import { Loading } from '../../layout/Page';
import { StepPage } from '../../layout/StepPage';
import { MappingTable } from '../../records/MappingTable';
import { NONE } from '../../records/table';
import { useFile } from '../../run/files';
import { Empty, Sheet, StackBar, Tabs } from '../../ui';

const NOT_FULL = ['partial', 'not_covered', 'unknown'];

/** Step 4: where every requirement and acceptance criterion landed in the components of step 3. */
export function MappingScreen() {
  const m = useFile<MappingOutput>('4-mapping/output.json');
  const comps = useFile<{ components: Component[] }>('3-components/output.json');
  if (m === undefined) return <StepPage step="4-mapping" title="Mapping"><Loading /></StepPage>;
  if (m === null) return <StepPage step="4-mapping" title="Mapping chưa chạy"><Empty>Bước 4 chưa ghi output.</Empty></StepPage>;
  const c = m.coverage;
  const names = new Map((comps?.components ?? []).map((x) => [x.id, x.name]));
  const gaps = m.mappings.filter((x) => NOT_FULL.includes(x.status));
  const criteria = c.criterionTargets ? ` Acceptance criterion: ${c.criterionCovered}/${c.criterionTargets} đã cover.` : '';

  return (
    <StepPage step="4-mapping" title={`${c.mapped}/${c.targets} target đã được map`}
      lead={`Mỗi requirement và acceptance criterion được map vào responsibility của component. Có link chưa có nghĩa là đã cover: trạng thái do LLM đánh giá, con số do code đếm.${criteria}`}>
      <Sheet className="px-[18px] py-3"><CoverageBar coverage={c} /></Sheet>
      <Tabs tabs={[
        { id: 'gaps', label: 'Chưa cover đủ', count: gaps.length,
          content: gaps.length === 0 ? <p className={NONE}>Không có target nào cover thiếu.</p> : <MappingTable mappings={gaps} names={names} /> },
        { id: 'all', label: 'Toàn bộ mapping', count: m.mappings.length, content: <MappingTable mappings={m.mappings} names={names} limit={20} /> },
      ]} />
    </StepPage>
  );
}

const CoverageBar = ({ coverage: c }: { coverage: Coverage }) => (
  <StackBar parts={[
    { label: 'covered', value: c.covered, className: 'bg-ink' },
    { label: 'partial', value: c.partial, className: 'bg-wait' },
    { label: 'not covered', value: c.notCovered, className: 'bg-bad' },
    { label: 'system-wide', value: c.systemWide, className: 'bg-accent' },
    { label: 'unknown', value: c.unknown, className: 'bg-rule' },
  ]} />
);
