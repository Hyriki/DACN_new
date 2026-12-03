import type { DataPolicy, DataRecord } from '../../api/types';
import { ROW } from '../../records/table';
import { cx } from '../../ui';

const ID_ROW = cx(ROW, 'grid-cols-[56px_minmax(0,1fr)_auto]');

/** keep_shared stands out: the style stage must keep that data in one store. */
const POLICY_TEXT: Record<DataPolicy, string> = { keep_shared: 'text-accent', splittable: 'text-ink-2', unknown: 'text-muted' };

/** The store policy of a data item; the word is always shown, the reason is in the tooltip. Runs from before the field read as unknown. */
const PolicyTag = ({ policy, reason }: { policy: DataPolicy; reason: string | null }) => (
  <span title={reason ?? 'The input does not show whether this data must stay in one shared store.'} className={cx('font-mono text-tag whitespace-nowrap', POLICY_TEXT[policy])}>
    {policy.replace(/_/g, ' ')}
  </span>
);

/** Data records of step 2: who writes them and whether their uses must share one current version. */
export const DataList = ({ data }: { data: DataRecord[] }) => (
  <ul className="m-0 grid list-none p-0 md:grid-cols-2">
    {data.map((d) => {
      const policy = d.policy ?? 'unknown';
      const reason = d.policyReason ?? null;
      return (
        <li key={d.id} className={ID_ROW}>
          <span className="font-mono text-tag font-medium">{d.id}</span>
          <span>
            {d.name}
            {reason && <span className="block text-meta text-ink-2">{reason}</span>}
          </span>
          <span className="flex flex-col items-end gap-0.5">
            <PolicyTag policy={policy} reason={reason} />
            <span className="font-mono text-tag text-muted">written by {d.writtenBy.join(' ') || '–'}</span>
          </span>
        </li>
      );
    })}
  </ul>
);
