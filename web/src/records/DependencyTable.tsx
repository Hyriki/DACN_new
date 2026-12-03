import type { Relationship } from '../api/types';
import { useRun } from '../run/context';
import { BasisMark, cx, Reqs, useMore } from '../ui';
import { HEAD, NONE, ROW } from './table';

const COLS = 'grid-cols-[56px_minmax(0,5fr)_minmax(0,7fr)_64px_minmax(64px,auto)]';

const MODE_TITLE: Record<string, string> = {
  sync: 'sync: the consumer waits for the answer',
  async: 'async: the consumer hands the work on and goes on',
  unknown: 'unknown: the input does not show whether the consumer waits',
};

interface DependencyTableProps {
  relationships: Relationship[];
  /** Component names by id. */
  names: Map<string, string>;
  /** Rows before the rest folds behind a switch. */
  limit?: number;
}

/** Dependencies between components: who needs whom, for what, whether it waits, and where that comes from. */
export function DependencyTable({ relationships, names, limit = 12 }: DependencyTableProps) {
  const { requirement } = useRun();
  const { shown, more } = useMore(relationships, limit);
  if (relationships.length === 0) return <p className={NONE}>No dependencies yet.</p>;
  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label="Dependencies between components" className="min-w-[640px]">
        <div role="row" className={cx(HEAD, COLS)}>
          <span role="columnheader">ID</span>
          <span role="columnheader">CONSUMER → PROVIDER</span>
          <span role="columnheader">CAPABILITY</span>
          <span role="columnheader">MODE</span>
          <span role="columnheader">SOURCE</span>
        </div>
        {shown.map((r) => (
          <div role="row" key={r.id} className={cx(ROW, COLS)}>
            <span role="cell" className="inline-flex items-center gap-1.5 font-mono text-tag font-medium">
              <BasisMark basis={r.basis} />{r.id.replace(/^REL/, '')}
            </span>
            <span role="cell" className="font-semibold">
              {names.get(r.from) ?? r.from} <span aria-hidden className="text-accent">→</span> {names.get(r.to) ?? r.to}
            </span>
            <span role="cell" className="text-ink-2">{r.capability}</span>
            <span role="cell" title={MODE_TITLE[r.mode ?? 'unknown']} className={cx('font-mono text-tag', (r.mode ?? 'unknown') === 'unknown' ? 'text-muted' : 'font-medium text-ink')}>
              {r.mode ?? 'unknown'}
            </span>
            <span role="cell"><Reqs ids={r.sourceRequirementIds} max={3} requirement={requirement} /></span>
          </div>
        ))}
        {more}
      </div>
    </div>
  );
}
