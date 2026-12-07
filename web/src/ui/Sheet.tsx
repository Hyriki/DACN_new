import type { ReactNode } from 'react';
import { cx, TAG } from './cx';

// The surfaces records are drawn on.

interface SheetProps {
  /** An ink strip across the top with a label on each side. */
  strip?: [ReactNode, ReactNode?];
  className?: string;
  children: ReactNode;
}

/** A white sheet on the paper: ink border, hard shadow. */
export function Sheet({ strip, className, children }: SheetProps) {
  return (
    <section className={cx('rounded-[3px] border-[1.5px] border-ink bg-sheet shadow-sheet', className)}>
      {strip && (
        <div className="flex items-center justify-between gap-3 bg-ink px-3.5 py-1.5 font-mono text-tag uppercase tracking-[0.07em] text-white">
          <span className="min-w-0 truncate">{strip[0]}</span>
          {strip[1] && <span className="max-w-4/5 flex-none text-right wrap-anywhere">{strip[1]}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

export interface Cell { label: string; value: ReactNode; tone?: 'wait' | 'muted' }
const CELL_TONE = { wait: 'text-wait', muted: 'text-ink-2' };

/** The title block of a drawing: labelled cells on a heavy frame. */
export function Cells({ items, className }: { items: Cell[]; className?: string }) {
  return (
    <dl className={cx('m-0 grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-px border-[1.5px] border-ink bg-ink', className)}>
      {items.map((c) => (
        <div key={c.label} className="bg-sheet px-3 pb-[7px] pt-1.5">
          <dt className={TAG}>{c.label}</dt>
          <dd className={cx('m-0 font-semibold', c.tone ? CELL_TONE[c.tone] : 'text-ink')}>{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center justify-center gap-2.5 rounded-[3px] border-[1.5px] border-dashed border-rule bg-sheet/60 p-8 text-center text-ink-2">
    {children}
  </div>
);
