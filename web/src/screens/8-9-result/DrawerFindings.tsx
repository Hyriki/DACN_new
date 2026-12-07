import { useState } from 'react';
import type { RunFinding } from '../../records/findings';
import { revisionCounts } from '../../records/findings';
import { NONE } from '../../records/table';
import { Chip, FindingList, TAG } from '../../ui';

// The run's findings in the records drawer, one revision at a time (the drawn one first), so the
// findings of earlier passes do not read as problems of the model on screen. The revision switch
// is drawn like the severity chips under it, at the drawer's table inset.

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
      <div role="group" aria-label="Findings of revision" className="flex flex-wrap items-center gap-1.5 border-b border-line px-[18px] py-1.5">
        <span className={`${TAG} mr-1`}>REVISION</span>
        {options.map((o) => <Chip key={o.id} on={picked === o.id} onClick={() => setPicked(o.id)}>{o.text}</Chip>)}
      </div>
      {shown.length ? <FindingList key={picked} findings={shown} inset="table" /> : <p className={NONE}>No findings in revision {picked}.</p>}
    </div>
  );
}
