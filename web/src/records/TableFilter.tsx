import type { ReactNode } from 'react';
import { cx, INPUT } from '../ui';

// The bar above a long record table: a text filter, any extra controls, and how many rows match.

interface TableFilterProps {
  /** What the rows are, for the field's name and the count: "dependencies". */
  label: string;
  query: string;
  onQuery: (query: string) => void;
  shown: number;
  total: number;
  /** More controls after the field (a basis switch, a legend). */
  children?: ReactNode;
}

/** A table shorter than this is read whole; it gets no filter. */
export const FILTER_FROM = 9;

export function TableFilter({ label, query, onQuery, shown, total, children }: TableFilterProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-[18px] py-2">
      <span className="w-[300px] max-w-full">
        <input type="search" aria-label={`Filter ${label}`} placeholder="Filter: component, requirement id, text…" value={query}
          onChange={(e) => onQuery(e.target.value)} className={cx(INPUT, 'h-8 py-0 text-meta')} />
      </span>
      {/* A switch wider than a narrow window scrolls on its own instead of being clipped. */}
      {children && <div className="grid max-w-full grid-cols-[max-content] overflow-x-auto">{children}</div>}
      <span aria-live="polite" className="ml-auto font-mono text-tag text-muted">{shown === total ? `${total} ${label}` : `${shown} of ${total} ${label}`}</span>
    </div>
  );
}
