import type { Finding } from '../api/types';
import { cx } from './cx';

const SEVERITY: Record<string, string> = {
  blocking: 'border-bad bg-bad text-white',
  warning: 'border-wait text-wait',
  info: 'border-rule text-ink-2',
};

/** Findings of a step: severity, rule id, the record it is about, the message. */
export function FindingList({ findings }: { findings: Finding[] }) {
  return (
    <ul className="m-0 grid list-none gap-px bg-line-2 p-0">
      {findings.map((f, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 bg-sheet px-3.5 py-2">
          <span className={cx('rounded-[2px] border px-1.5 font-mono text-tag uppercase', SEVERITY[f.severity])}>{f.severity}</span>
          <code className="font-mono text-tag font-medium">{f.ruleId}</code>
          {f.recordId && <code className="font-mono text-tag text-muted">{f.recordId}</code>}
          <span className="flex-[1_1_320px] text-ink-2">{f.message}</span>
        </li>
      ))}
    </ul>
  );
}
