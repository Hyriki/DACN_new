import { useState } from 'react';
import type { Mapping } from '../api/types';
import { useRun } from '../run/context';
import { cx, Ids, Req, StatusMark, useMore } from '../ui';
import { filterMappings } from './filter';
import { HEAD, NONE, ROW } from './table';
import { FILTER_FROM, TableFilter } from './TableFilter';

// MISSING is a dash on most rows; the component chips get the width.
const COLS = 'grid-cols-[96px_112px_minmax(0,6fr)_minmax(0,3fr)]';

interface MappingTableProps {
  mappings: Mapping[];
  /** Component names by id. */
  names: Map<string, string>;
  limit?: number;
}

/** Where each requirement or acceptance criterion landed, and what is still not covered. */
export function MappingTable({ mappings, names, limit = 12 }: MappingTableProps) {
  const { requirement } = useRun();
  const [query, setQuery] = useState('');
  const rows = filterMappings(mappings, names, query);
  const { shown, more } = useMore(rows, limit);
  if (mappings.length === 0) return <p className={NONE}>No mappings here.</p>;
  return (
    <div>
      {mappings.length >= FILTER_FROM && <TableFilter label="mappings" query={query} onQuery={setQuery} shown={rows.length} total={mappings.length} />}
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
        </div>
      </div>
      {rows.length === 0 && <p className={NONE}>No mapping matches the filter.</p>}
      {more}
    </div>
  );
}
