import type { Component } from '../../api/types';
import { Loading } from '../../layout/Page';
import { StepPage } from '../../layout/StepPage';
import { ComponentsBrowser } from '../../records/ComponentsBrowser';
import { useFile } from '../../run/files';
import { BasisLegend, Empty, Sheet } from '../../ui';

/** Step 3: the first cut of components, before the 5-7 loop changes them. */
export function ComponentsScreen() {
  const out = useFile<{ components: Component[] }>('3-components/output.json');
  if (out === undefined) return <StepPage step="3-components" title="Components"><Loading /></StepPage>;
  if (out === null) return <StepPage step="3-components" title="Components chưa chạy"><Empty>Bước 3 chưa ghi output.</Empty></StepPage>;
  const responsibilities = out.components.flatMap((c) => c.responsibilities);
  const count = (basis: string) => responsibilities.filter((r) => r.basis === basis).length;

  return (
    <StepPage step="3-components" title={`${out.components.length} component, ${responsibilities.length} responsibility`}
      lead={`Operation và responsibility được gom thành candidate component, mỗi component có lý do đặt ranh giới. ${count('explicit')} responsibility có nguồn trực tiếp, ${count('inferred')} là suy luận, ${count('unknown')} chưa rõ.`}>
      <Sheet>
        <div className="border-b border-line px-[18px] py-2"><BasisLegend /></div>
        <ComponentsBrowser components={out.components} />
      </Sheet>
    </StepPage>
  );
}
