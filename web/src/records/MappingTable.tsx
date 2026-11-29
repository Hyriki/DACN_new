import type { Mapping } from '../api/types';
import { useRun } from '../run/context';
import { cx, Ids, Req, StatusMark, useMore } from '../ui';
import { HEAD, NONE, ROW } from './table';

const COLS = 'grid-cols-[96px_112px_minmax(0,4fr)_minmax(0,5fr)]';

interface MappingTableProps {
  mappings: Mapping[];
  /** Component names by id. */
  names: Map<string, string>;
  limit?: number;
}

/** Where each requirement or acceptance criterion landed, and what is still not covered. */
export function MappingTable({ mappings, names, limit = 12 }: MappingTableProps) {
  const { requirement } = useRun();
  const { shown, more } = useMore(mappings, limit);
  if (mappings.length === 0) return <p className={NONE}>No mappings here.</p>;
  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label="Requirement-to-component mappings" className="min-w-[640px]">
        <div role="row" className={cx(HEAD, COLS)}>
          <span role="columnheader">TARGET</span>
          <span role="columnheader">STATUS</span>
          <span role="columnheader">COMPONENT</span>
          <span role="columnheader">MISSING</span>
        </div>
        {shown.map((m) => (
          <div role="row" key={m.id} className={cx(ROW, COLS)}>
            <span role="cell"><Req id={m.target.requirementId} index={m.target.criterionIndex} requirement={requirement} /></span>
            <span role="cell"><StatusMark status={m.status} /></span>
            <span role="cell"><Ids ids={m.componentIds} names={names} /></span>
            <span role="cell" className="text-ink-2">{m.uncovered ?? '–'}</span>
          </div>
        ))}
        {more}
      </div>
    </div>
  );
}
