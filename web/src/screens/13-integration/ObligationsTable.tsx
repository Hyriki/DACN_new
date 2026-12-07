import type { SystemObligation } from '../../api/types';
import { HEAD, NONE, ROW } from '../../records/table';
import { ScrollX } from '../../layout/ScrollX';
import { cx, Sheet } from '../../ui';

const COLS = 'grid-cols-[44px_minmax(110px,auto)_96px_120px_minmax(200px,2fr)]';
const STATUS_TONE: Record<string, string | undefined> = { unassigned: 'text-bad', unknown: 'text-wait' };

/** Each NFR and constraint with who carries it: quanta, the whole system, or stage 4.8 (deployment). */
export function ObligationsTable({ obligations }: { obligations: SystemObligation[] }) {
  return (
    <Sheet strip={['System obligations', `${obligations.length} NFR / constraints`]}>
      {obligations.length === 0 ? <p className={NONE}>The input has no NFR or constraint.</p> : (
        <ScrollX>
          <div role="table" aria-label="System obligations" className="min-w-[660px]">
            <div role="row" className={cx(HEAD, COLS)}>
              <span role="columnheader">ID</span><span role="columnheader">REQ</span><span role="columnheader">STATUS</span>
              <span role="columnheader">SCOPE</span><span role="columnheader">BASIS</span>
            </div>
            {obligations.map((o) => (
              <div role="row" key={o.id} className={cx(ROW, COLS)}>
                <span role="cell" className="font-mono text-tag font-semibold">{o.id}</span>
                <span role="cell" className="whitespace-nowrap font-mono text-tag">{o.requirementId}</span>
                <span role="cell" className={cx('font-semibold', STATUS_TONE[o.status])}>{o.status}</span>
                <span role="cell" className="font-mono text-tag">{o.scope === 'system' ? 'system' : o.scope.join(', ') || '–'}</span>
                <span role="cell" className="text-meta text-ink-2">{o.basis}</span>
              </div>
            ))}
          </div>
        </ScrollX>
      )}
    </Sheet>
  );
}
