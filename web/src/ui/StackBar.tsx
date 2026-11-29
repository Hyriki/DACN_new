import { cx } from './cx';

export interface BarPart { label: string; value: number; className: string }

/** A horizontal stacked bar with its legend. Parts of zero stay in the legend, not in the bar. */
export function StackBar({ parts }: { parts: BarPart[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className="grid gap-2">
      <div role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')} className="flex h-3.5 gap-0.5 border-[1.5px] border-ink bg-sheet p-px">
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} className={cx('block h-full', p.className)} style={{ width: `${(p.value / total) * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-2">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <i className={cx('inline-block size-2.5', p.className)} />
            {p.label} <b className="font-mono text-ink">{p.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
