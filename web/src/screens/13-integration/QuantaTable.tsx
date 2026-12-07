import type { IntegratedQuantum } from '../../api/types';
import { HEAD, NONE, ROW } from '../../records/table';
import { ScrollX } from '../../layout/ScrollX';
import { cx, Sheet } from '../../ui';
import { styleText } from './labels';

const COLS = 'grid-cols-[48px_minmax(200px,2fr)_minmax(130px,1fr)_minmax(110px,0.8fr)_minmax(150px,1.2fr)]';

/** The integrated quanta: members, the style of the approved 4.6 bundle (or unknown), distribution and the reviewed 4.5 labels. */
export function QuantaTable({ quanta, names }: { quanta: IntegratedQuantum[]; names: Map<string, string> }) {
  return (
    <Sheet strip={['Quanta', `${quanta.length}`]}>
      {quanta.length === 0 ? <p className={NONE}>No quantum.</p> : (
        <ScrollX>
          <div role="table" aria-label="Integrated quanta" className="min-w-[700px]">
            <div role="row" className={cx(HEAD, COLS)}>
              <span role="columnheader">ID</span>
              <span role="columnheader">MEMBERS</span>
              <span role="columnheader">STYLE</span>
              <span role="columnheader">DISTRIBUTION</span>
              <span role="columnheader">CHARACTERISTICS</span>
            </div>
            {quanta.map((q) => (
              <div role="row" key={q.id} className={cx(ROW, COLS)}>
                <span role="cell" className="font-mono text-tag font-semibold">{q.id}</span>
                <span role="cell">
                  {q.componentIds.map((c) => <span key={c} className="mr-2 inline-block"><code className="font-mono text-tag text-muted">{c}</code> {names.get(c) ?? ''}</span>)}
                </span>
                <span role="cell" className={cx('font-semibold', q.style === 'unknown' && 'text-wait')}>
                  «{styleText(q.style)}»{q.styleSource === 'approved_bundle' && <span className="ml-1.5 font-mono text-tag text-accent">4.6 approved</span>}
                </span>
                <span role="cell" className="font-mono text-tag">{q.distribution.replace('_', ' ')}</span>
                <span role="cell" className="font-mono text-tag text-ink-2">{q.labels.join(', ') || '–'}</span>
              </div>
            ))}
          </div>
        </ScrollX>
      )}
    </Sheet>
  );
}
