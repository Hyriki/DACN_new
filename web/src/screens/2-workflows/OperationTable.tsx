import type { Operation } from '../../api/types';
import { HEAD, ROW } from '../../records/table';
import { cx, Ids, useMore } from '../../ui';

const COLS = 'grid-cols-[56px_minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)]';

interface OperationTableProps {
  operations: Operation[];
  /** Data record names by id. */
  dataNames: Map<string, string>;
}

/** Operations of step 2: who does them and which data they read and write. */
export function OperationTable({ operations, dataNames }: OperationTableProps) {
  const { shown, more } = useMore(operations, 14);
  return (
    <div>
      <div className="overflow-x-auto">
        <div role="table" aria-label="Operations" className="min-w-[680px]">
          <div role="row" className={cx(HEAD, COLS)}>
            <span role="columnheader">ID</span>
            <span role="columnheader">OPERATION · ACTOR</span>
            <span role="columnheader">READS</span>
            <span role="columnheader">WRITES</span>
          </div>
          {shown.map((o) => (
            <div role="row" key={o.id} className={cx(ROW, COLS)}>
              <span role="cell" className="font-mono text-tag font-medium">{o.id}</span>
              <span role="cell">
                <span className="font-semibold">{o.name}</span>
                <span className="block text-meta text-ink-2">{o.actors.join(', ') || 'no actor'}</span>
              </span>
              <span role="cell"><Ids ids={o.reads} names={dataNames} /></span>
              <span role="cell"><Ids ids={o.writes} names={dataNames} /></span>
            </div>
          ))}
        </div>
      </div>
      {more}
    </div>
  );
}
