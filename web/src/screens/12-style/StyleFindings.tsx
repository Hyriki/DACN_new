import type { Finding, Severity } from '../../api/types';
import { FindingList, Sheet } from '../../ui';

const UNKNOWN_CHAR = 'STEP12-UNKNOWN-CHARACTERISTIC';
const GROUPS: { severity: Severity; title: string; open: boolean }[] = [
  { severity: 'blocking', title: 'Blocking', open: true },
  { severity: 'warning', title: 'Warnings', open: false },
  { severity: 'info', title: 'Info', open: false },
];

/** The findings of the last computation by severity; characteristics the style knowledge cannot rate come first. */
export function StyleFindings({ findings }: { findings: Finding[] }) {
  const unknown = findings.filter((f) => f.ruleId === UNKNOWN_CHAR);
  const count = (s: Severity) => findings.filter((f) => f.severity === s).length;

  return (
    <Sheet strip={['Findings', `${count('blocking')} blocking · ${count('warning')} warning`]}>
      {unknown.length > 0 && (
        <div className="grid gap-1 border-b border-line-2 bg-wait-soft px-3.5 py-2.5 text-meta">
          <b className="text-ink">Not rated by the style knowledge ({unknown.length})</b>
          <span className="text-ink-2">These characteristics keep their weight but score 0.5 for every style, so they do not tell the styles apart.</span>
          <ul className="m-0 grid list-disc gap-0.5 pl-4 text-ink-2">{unknown.map((f, i) => <li key={i}>{f.message}</li>)}</ul>
        </div>
      )}
      {findings.length === 0 && <p className="m-0 px-3.5 py-3 text-ink-2">No findings.</p>}
      {GROUPS.map(({ severity, title, open }) => {
        const list = findings.filter((f) => f.severity === severity);
        if (list.length === 0) return null;
        return (
          <details key={severity} open={open} className="border-b border-line-2 last:border-b-0">
            <summary className="cursor-pointer px-3.5 py-2 text-meta font-semibold">{title} ({list.length})</summary>
            <FindingList findings={list} />
          </details>
        );
      })}
    </Sheet>
  );
}
