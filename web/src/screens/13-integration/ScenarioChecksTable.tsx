import type { ScenarioCheck } from '../../api/types';
import { HEAD, NONE, ROW } from '../../records/table';
import { ScrollX } from '../../layout/ScrollX';
import { cx, Sheet } from '../../ui';

const COLS = 'grid-cols-[56px_minmax(120px,1fr)_minmax(120px,1fr)_80px_130px]';
const STATUS_TONE: Record<string, string | undefined> = { missing_connector: 'text-bad', unknown: 'text-wait' };

/** Each step 5 scenario projected on the quanta: the path, the crossings and the connectors that carry them. */
export function ScenarioChecksTable({ checks }: { checks: ScenarioCheck[] }) {
  const crossing = checks.filter((c) => c.status !== 'local');
  return (
    <Sheet strip={['Scenario checks', `${crossing.length} of ${checks.length} cross quanta`]}>
      {crossing.length === 0 ? <p className={NONE}>Every scenario stays inside one quantum.</p> : (
        <ScrollX>
          <div role="table" aria-label="Scenario checks" className="min-w-[560px]">
            <div role="row" className={cx(HEAD, COLS)}>
              <span role="columnheader">SCENARIO</span><span role="columnheader">QUANTA PATH</span><span role="columnheader">CONNECTORS</span>
              <span role="columnheader">SYNC</span><span role="columnheader">STATUS</span>
            </div>
            {crossing.map((c) => (
              <div role="row" key={c.scenarioId} className={cx(ROW, COLS)}>
                <span role="cell" className="font-mono text-tag font-semibold">{c.scenarioId}</span>
                <span role="cell" className="font-mono text-tag">{c.quantaPath.join(' → ') || '–'}</span>
                <span role="cell" className="font-mono text-tag">{c.connectorIds.join(', ') || '–'}</span>
                <span role="cell" className="font-mono text-tag">{c.syncCrossings}</span>
                <span role="cell" className={cx('font-semibold', STATUS_TONE[c.status])}>{c.status.replace('_', ' ')}</span>
              </div>
            ))}
          </div>
        </ScrollX>
      )}
    </Sheet>
  );
}
