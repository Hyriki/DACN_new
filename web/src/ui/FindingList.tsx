import { useState } from 'react';
import type { Finding } from '../api/types';
import { Chip } from './Chip';
import { cx } from './cx';
import { bySeverity, severityCounts } from './findings';

const SEVERITY: Record<string, string> = {
  blocking: 'border-bad bg-bad text-white',
  warning: 'border-wait text-wait',
  info: 'border-rule text-ink-2',
};

/** A list this long gets chips to show one severity at a time. */
const CHIPS_FROM = 6;

/** Side padding of the rows: a sheet's (under its strip) by default, a table's in the records drawer. */
type Inset = 'sheet' | 'table';
const INSET: Record<Inset, string> = { sheet: 'px-3.5', table: 'px-[18px]' };

/** A finding, with the step folder it comes from when the list mixes steps. */
type Item = Finding & { where?: string };

/**
 * Findings, most severe first: the message, then on a quiet line the rule id, where it comes from
 * and the record it is about. A long list with mixed severities can be narrowed to one.
 */
export function FindingList({ findings, inset = 'sheet' }: { findings: Item[]; inset?: Inset }) {
  const [only, setOnly] = useState<string | null>(null);
  const counts = severityCounts(findings);
  const chips = findings.length >= CHIPS_FROM && counts.length > 1;
  const shown = bySeverity(chips && only ? findings.filter((f) => f.severity === only) : findings);
  return (
    <div>
      {chips && (
        <div role="group" aria-label="Show findings of one severity" className={cx('flex flex-wrap items-center gap-1.5 border-b border-line-2 bg-wash py-1.5', INSET[inset])}>
          <Chip on={only === null} onClick={() => setOnly(null)}>all {findings.length}</Chip>
          {counts.map((c) => (
            <Chip key={c.severity} on={only === c.severity} onClick={() => setOnly(only === c.severity ? null : c.severity)}>
              {c.severity} {c.count}
            </Chip>
          ))}
        </div>
      )}
      <ul className="m-0 grid list-none gap-px bg-line-2 p-0">
        {shown.map((f, i) => (
          // A fixed chip column, so every message starts at the same x whatever its severity.
          <li key={i} className={cx('grid grid-cols-[76px_minmax(0,1fr)] items-baseline gap-x-2.5 bg-sheet py-2', INSET[inset])}>
            <span className={cx('justify-self-start rounded-[2px] border px-1.5 font-mono text-tag uppercase', SEVERITY[f.severity] ?? SEVERITY.info)}>{f.severity}</span>
            <span className="min-w-0 text-ink">{f.message}</span>
            <span className="col-start-2 mt-0.5 flex flex-wrap gap-x-2 font-mono text-tag text-muted">
              <code>{f.ruleId}</code>
              {f.where && <span>{f.where}</span>}
              {f.recordId && <code>{f.recordId}</code>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
