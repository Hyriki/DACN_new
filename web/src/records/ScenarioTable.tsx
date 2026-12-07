import { useState } from 'react';
import type { Scenario } from '../api/types';
import { cx, StatusMark, useMore } from '../ui';
import { filterScenarios } from './filter';
import { HEAD, NONE, ROW } from './table';
import { FILTER_FROM, TableFilter } from './TableFilter';

const COLS = 'grid-cols-[48px_minmax(0,3fr)_112px_minmax(0,7fr)]';

const NO_NAMES = new Map<string, string>();

/** Scenario walkthroughs of step 5: does the model carry each one end to end. */
export function ScenarioTable({ scenarios, names = NO_NAMES, limit = 8 }: { scenarios: Scenario[]; names?: Map<string, string>; limit?: number }) {
  const [query, setQuery] = useState('');
  const rows = filterScenarios(scenarios, names, query);
  const { shown, more } = useMore(rows, limit);
  if (scenarios.length === 0) return <p className={NONE}>No scenarios yet.</p>;
  return (
    <div>
      {scenarios.length >= FILTER_FROM && <TableFilter label="scenarios" query={query} onQuery={setQuery} shown={rows.length} total={scenarios.length} />}
      <div className="overflow-x-auto">
        <div role="table" aria-label="Scenario walkthrough" className="min-w-[680px]">
          <div role="row" className={cx(HEAD, COLS)}>
            <span role="columnheader">ID</span>
            <span role="columnheader">SCENARIO</span>
            <span role="columnheader">STATUS</span>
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
                {s.uncovered && <span className="mt-1 block text-wait">Not covered: {s.uncovered}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      {rows.length === 0 && <p className={NONE}>No scenario matches the filter.</p>}
      {more}
    </div>
  );
}
