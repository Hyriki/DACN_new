import { cx } from './cx';

interface SegmentsProps<T extends string | number> {
  label: string;
  value: T;
  options: { id: T; text: string }[];
  onPick: (id: T) => void;
}

/** One choice out of a few, drawn as joined cells (the revision of a loop step). */
export function Segments<T extends string | number>({ label, value, options, onPick }: SegmentsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-[2px] border border-ink bg-sheet font-mono text-meta">
      {options.map((o, i) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onPick(o.id)}
          className={cx('h-[30px] whitespace-nowrap px-2.5', i > 0 && 'border-l border-ink', o.id === value ? 'bg-ink font-semibold text-white' : 'text-ink-2 hover:bg-wash')}>
          {o.text}
        </button>
      ))}
    </div>
  );
}
