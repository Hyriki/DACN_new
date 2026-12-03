import type { Basis, RunState } from '../api/types';
import { cx } from './cx';

// Small marks that say what state something is in. The word is always beside the mark or in its
// label: colour alone never carries a state.

const STATE: Record<RunState, { text: string; dot: string }> = {
  running: { text: 'running', dot: 'bg-accent animate-pulse' },
  awaiting_answers: { text: 'awaiting Solution Architect', dot: 'bg-wait' },
  done: { text: 'done', dot: 'bg-ink' },
  failed: { text: 'failed', dot: 'bg-bad' },
  interrupted: { text: 'stopped', dot: 'bg-bad' },
};
export const stateText = (state: RunState) => STATE[state].text;
export const StateDot = ({ state }: { state: RunState }) => <span aria-hidden className={cx('size-2 flex-none rounded-full', STATE[state].dot)} />;

/** In the diagram's own colours: black explicit, grey inferred, orange unknown. */
const basisShape = (basis: string) => (basis === 'explicit' ? 'bg-ink' : basis === 'inferred' ? 'border-2 border-inferred' : 'bg-wait');

/** How a record is grounded in the requirements. */
export const BasisMark = ({ basis }: { basis: Basis | string }) => (
  <span role="img" aria-label={basis} title={basis} className={cx('inline-block size-2.5 flex-none rounded-full', basisShape(basis))} />
);

const LEGEND = [
  { basis: 'explicit', text: 'explicit: stated in a requirement' },
  { basis: 'inferred', text: 'inferred: derived' },
  { basis: 'unknown', text: 'unknown: needs Solution Architect confirmation' },
];
export const BasisLegend = () => (
  <span className="inline-flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-2">
    {LEGEND.map((l) => (
      <span key={l.basis} className="inline-flex items-center gap-1.5">
        <span aria-hidden className={cx('size-2.5 rounded-full', basisShape(l.basis))} />
        {l.text}
      </span>
    ))}
  </span>
);

const STATUS_MARK: Record<string, string> = {
  covered: 'bg-ink',
  partial: 'bg-wait',
  not_covered: 'bg-bad',
  system_wide: 'bg-accent',
  unknown: 'border-2 border-inferred',
};
const STATUS_TEXT: Record<string, string> = { not_covered: 'text-bad', partial: 'text-wait' };

/** Coverage of a mapping or a scenario. */
export const StatusMark = ({ status }: { status: string }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
    <span aria-hidden className={cx('size-2.5 flex-none rounded-[1px]', STATUS_MARK[status] ?? STATUS_MARK.unknown)} />
    <span className={cx('font-mono text-tag', STATUS_TEXT[status] ?? 'text-ink-2')}>{status.replace(/_/g, ' ')}</span>
  </span>
);
