import type { Finding } from '../../api/types';
import { FindingList, Sheet } from '../../ui';
import { byTier } from './tiers';

/** Findings of the facts call and of the model, grouped by check tier; a tier with a warning or a block is open. */
export function DeploymentFindings({ findings }: { findings: Finding[] }) {
  const count = (s: Finding['severity']) => findings.filter((f) => f.severity === s).length;
  return (
    <Sheet strip={['Findings', `${count('blocking')} blocking · ${count('warning')} warning · ${count('info')} info`]}>
      {findings.length === 0 && <p className="m-0 px-3.5 py-3 text-ink-2">No findings.</p>}
      {byTier(findings).map(({ key, title, findings: list }) => list.length === 0 ? null : (
        <details key={key} open={list.some((f) => f.severity !== 'info')} className="border-b border-line-2 last:border-b-0">
          <summary className="cursor-pointer px-3.5 py-2 text-meta font-semibold">{title} ({list.length})</summary>
          <FindingList findings={list} />
        </details>
      ))}
    </Sheet>
  );
}
