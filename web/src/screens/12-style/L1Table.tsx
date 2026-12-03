import type { L1Row, Style } from '../../api/types';
import { HEAD, NONE, ROW } from '../../records/table';
import { cx } from '../../ui';
import { fmt3, styleName } from './names';

const COLS = 'grid-cols-[44px_minmax(150px,2fr)_repeat(4,72px)_minmax(110px,1.4fr)]';

/** The system styles (L1) ranked: U_L1 combines U_char and the structural fit SF, with the evidence N and the engine's flags. */
export function L1Table({ rows, top3 }: { rows: L1Row[]; top3: Style[] }) {
  if (rows.length === 0) return <p className={NONE}>No system style was ranked.</p>;
  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label="System styles (L1) ranked" className="min-w-[680px]">
        <div role="row" className={cx(HEAD, COLS)}>
          <span role="columnheader">RANK</span>
          <span role="columnheader">STYLE</span>
          <span role="columnheader" title="Score of the system style, from U_char and SF">U_L1</span>
          <span role="columnheader" title="Utility from the weighted characteristics">U_CHAR</span>
          <span role="columnheader" title="Structural fit">SF</span>
          <span role="columnheader" title="Evidence behind the score">N</span>
          <span role="columnheader">FLAGS</span>
        </div>
        {rows.map((r) => (
          <div role="row" key={r.style} className={cx(ROW, COLS, top3.includes(r.style) && 'bg-accent-soft')}>
            <span role="cell" className="font-mono text-tag font-semibold">{r.rank}</span>
            <span role="cell" className="font-semibold">
              {styleName(r.style)}{top3.includes(r.style) && <span className="ml-1.5 font-mono text-tag text-accent">top 3</span>}
            </span>
            <span role="cell" className="font-mono text-tag font-semibold">{fmt3(r.uL1)}</span>
            <span role="cell" className="font-mono text-tag">{fmt3(r.uChar)}</span>
            <span role="cell" className="font-mono text-tag">{fmt3(r.sf)}</span>
            <span role="cell" className="font-mono text-tag">{fmt3(r.n)}</span>
            <span role="cell" className="font-mono text-tag text-wait">{r.flags.join(', ') || <span className="text-muted">–</span>}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
