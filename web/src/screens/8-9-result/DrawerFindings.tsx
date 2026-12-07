import { useState } from 'react';
import type { RunFinding } from '../../records/findings';
import { revisionCounts } from '../../records/findings';
import { NONE } from '../../records/table';
import { FindingList, Segments } from '../../ui';

// The run's findings in the records drawer, one revision at a time (the drawn one first), so the
// findings of earlier passes do not read as problems of the model on screen.

const ALL = -1;

export function DrawerFindings({ findings, revision }: { findings: RunFinding[]; revision: number }) {
  const [picked, setPicked] = useState(revision);
  const revisions = revisionCounts(findings);
  if (!revisions.some((r) => r.revision === revision)) revisions.unshift({ revision, count: 0 });
  const shown = picked === ALL ? findings : findings.filter((f) => f.revision === picked);
  const options = [
    ...revisions.map((r) => ({ id: r.revision, text: `rev ${r.revision}${r.revision === revision ? ' (drawn)' : ''} · ${r.count}` })),
    { id: ALL, text: `all · ${findings.length}` },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-3.5 py-2">
        <span className="font-mono text-tag tracking-[0.07em] text-muted">REVISION</span>
        <Segments label="Findings of revision" value={picked} options={options} onPick={setPicked} />
      </div>
      {shown.length ? <FindingList key={picked} findings={shown} /> : <p className={NONE}>No findings in revision {picked}.</p>}
    </div>
  );
}
