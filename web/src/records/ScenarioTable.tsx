import type { Scenario } from '../api/types';
import { cx, StatusMark, useMore } from '../ui';
import { HEAD, NONE, ROW } from './table';

const COLS = 'grid-cols-[48px_minmax(0,3fr)_112px_minmax(0,7fr)]';

/** Scenario walkthroughs of step 5: does the model carry each one end to end. */
export function ScenarioTable({ scenarios, limit = 8 }: { scenarios: Scenario[]; limit?: number }) {
  const { shown, more } = useMore(scenarios, limit);
  if (scenarios.length === 0) return <p className={NONE}>Chưa có scenario nào.</p>;
  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label="Scenario walkthrough" className="min-w-[680px]">
        <div role="row" className={cx(HEAD, COLS)}>
          <span role="columnheader">ID</span>
          <span role="columnheader">SCENARIO</span>
          <span role="columnheader">TRẠNG THÁI</span>
          <span role="columnheader">WALKTHROUGH</span>
        </div>
        {shown.map((s) => (
          <div role="row" key={s.id} className={cx(ROW, COLS)}>
            <span role="cell" className="font-mono text-tag font-medium">{s.id}</span>
            <span role="cell">
              <span className="font-semibold">{s.name}</span>
              <span className="block font-mono text-tag text-muted">{s.kind}</span>
            </span>
            <span role="cell"><StatusMark status={s.status} /></span>
            <span role="cell" className="min-w-0 text-ink-2">
              <span className="clamp-2" title={s.walkthrough}>{s.walkthrough}</span>
              {s.uncovered && <span className="mt-1 block text-wait">Chưa cover: {s.uncovered}</span>}
            </span>
          </div>
        ))}
        {more}
      </div>
    </div>
  );
}
