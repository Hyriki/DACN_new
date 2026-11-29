import { cx } from './cx';

interface IdsProps {
  ids: string[];
  /** Names shown beside the ids: `C1 Appointment management`. */
  names?: Map<string, string>;
}

/** Record ids (components, data, operations) as chips. */
export function Ids({ ids, names }: IdsProps) {
  if (ids.length === 0) return <span className="font-mono text-tag text-muted">–</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {ids.map((id) => (
        <span key={id} className={cx('inline-flex max-w-full items-baseline gap-1 rounded-[2px] border border-line bg-wash px-1.5 text-tag leading-5 text-ink')}>
          <b className="whitespace-nowrap font-mono font-medium">{id}</b>
          {names?.get(id) && <span className="min-w-0">{names.get(id)}</span>}
        </span>
      ))}
    </span>
  );
}
