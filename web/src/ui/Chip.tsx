import type { ReactNode } from 'react';
import { cx } from './cx';

// A small toggle in a row of filters (one severity, one revision): ink when on.

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cx('rounded-[2px] border px-2 py-0.5 font-mono text-tag', on ? 'border-ink bg-ink text-white' : 'border-line bg-sheet text-ink-2 hover:border-ink')}>
      {children}
    </button>
  );
}
