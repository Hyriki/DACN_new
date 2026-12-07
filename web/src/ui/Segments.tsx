import { cx } from './cx';

interface SegmentsProps<T extends string | number> {
  label: string;
  value: T;
  options: { id: T; text: string }[];
  onPick: (id: T) => void;
}

// No overflow clipping on the group: it would cut the focus ring of a cell down to a sliver. The
// focused cell rises above its neighbours and draws its ring just inside its own edge instead.
const CELL = 'whitespace-nowrap px-2.5 first:rounded-l-[1px] last:rounded-r-[1px] focus-visible:relative focus-visible:z-10 focus-visible:outline-offset-[-2px]';

/** One choice out of a few, drawn as joined cells (the revision of a loop step). */
export function Segments<T extends string | number>({ label, value, options, onPick }: SegmentsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex h-control flex-none rounded-[2px] border border-ink bg-sheet font-mono text-meta">
      {options.map((o, i) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onPick(o.id)}
          className={cx(CELL, i > 0 && 'border-l border-ink', o.id === value ? 'bg-ink font-semibold text-white' : 'text-ink-2 hover:bg-hover')}>
          {o.text}
        </button>
      ))}
    </div>
  );
}
