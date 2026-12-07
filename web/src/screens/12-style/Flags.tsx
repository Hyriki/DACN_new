import { flagLabel } from './names';

/** The engine's flags (LOW_EVIDENCE, TOSS_UP, …) in words, each with its code in the tooltip. */
export function Flags({ flags }: { flags: string[] }) {
  if (flags.length === 0) return <span className="text-muted">–</span>;
  return (
    <span className="font-mono text-tag text-wait">
      {flags.map((f, i) => <span key={f} title={f}>{i > 0 && ', '}{flagLabel(f)}</span>)}
    </span>
  );
}
