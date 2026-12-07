import type { ReactNode } from 'react';
import type { SubstepState } from '../pipeline/quantum';
import { cx, TAG } from '../ui';

// The steps inside a stage (4.4, 4.5) as one row of tabs, built the same on every stage: the position and
// its state mark, the name on its own line, a short status. A group label names the row; each tab shows a hover.

const MARK: Record<SubstepState, string> = { done: '✓', available: '→', waiting: '…', failed: '✕', idle: '', locked: '🔒' };
const TONE: Partial<Record<SubstepState, string>> = {
  done: 'border-ink text-ink',
  failed: 'border-bad text-bad',
  waiting: 'border-wait text-wait',
};

interface TabProps {
  /** Position, e.g. `1 / 2`. */
  mark: string;
  name: string;
  sub: string;
  state: SubstepState;
  current: boolean;
  onOpen: () => void;
}

export function SubstepTab({ mark, name, sub, state, current, onOpen }: TabProps) {
  const locked = state === 'locked';
  return (
    <button type="button" disabled={locked} aria-current={current ? 'step' : undefined} onClick={onOpen}
      className={cx('min-w-0 border px-2.5 py-1.5 text-left transition-colors',
        current ? 'border-accent bg-accent-soft text-accent' : cx('bg-sheet', TONE[state] ?? 'border-line text-ink-2'),
        !current && !locked && 'hover:border-accent hover:bg-wash', locked && 'cursor-not-allowed')}>
      <span className="block font-mono text-tag">{mark} {MARK[state]}</span>
      <b className="block break-words">{name}</b>
      <span className="line-clamp-2 text-tag text-muted" title={sub}>{sub}</span>
    </button>
  );
}

/** A labelled row of tabs; `cols` sets the grid columns. */
export function SubstepGroup({ label, cols, children }: { label: string; cols: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <span className={TAG}>{label.toUpperCase()}</span>
      <div className={cx('grid gap-1.5', cols)}>{children}</div>
    </div>
  );
}
