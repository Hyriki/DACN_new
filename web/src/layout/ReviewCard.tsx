import { useState } from 'react';
import { api } from '../api/client';
import type { Finding, Review } from '../api/types';
import { fmtTime } from '../pipeline/format';
import { STOP_LABEL } from '../pipeline/status';
import { useRun } from '../run/context';
import { Button, cx, FindingList, INPUT, Sheet } from '../ui';

// Step 9 (also stage 4.4's human review): accept or reject the revision that is drawn. A decision is added to
// the run's review log; earlier ones stay. Once the revision is decided the card says so, and the controls to
// decide again fold away under "Change decision". Nothing is shown before step 8 has drawn a diagram.

export function ReviewCard() {
  const { detail, caseName, run, reload, drafts, setDrafts } = useRun();
  const [findings, setFindings] = useState<Finding[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pkg = detail.package;
  if (!pkg?.rendered) return null;
  const latest = detail.reviews.filter((r) => r.revision === pkg.revision).at(-1);
  const cannotDecide = busy || detail.state === 'running';

  /** The comment and the two buttons; secondary once a decision exists, so changing it is a deliberate step. */
  const controls = (primary: boolean) => (
    <>
      <input type="text" aria-label="Comment on the review decision" placeholder="Comment (on reject: what must change)" className={INPUT}
        value={drafts.comment} onChange={(e) => setDrafts((d) => ({ ...d, comment: e.target.value }))} />
      <div className="flex gap-2">
        <Button variant={primary ? 'accent' : 'outline'} className="flex-1" disabled={cannotDecide || latest?.decision === 'accept'} onClick={() => send('accept')}>
          Accept rev {pkg.revision}
        </Button>
        <Button className="flex-1" disabled={cannotDecide || latest?.decision === 'reject'} onClick={() => send('reject')}>Reject rev {pkg.revision}</Button>
      </div>
    </>
  );

  const send = async (decision: 'accept' | 'reject') => {
    setBusy(true);
    try {
      const res = await api.review(caseName, run, { revision: pkg.revision, decision, comment: drafts.comment });
      setFindings(res.findings);
      setError(null);
      if (res.ok) setDrafts((d) => ({ ...d, comment: '' }));
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet strip={['9 · Review', `rev ${pkg.revision}`]}>
      <div className="grid gap-2.5 px-3.5 pb-3.5 pt-3">
        <Decision latest={latest} revision={pkg.revision} />
        <p className="m-0 text-ink-2">
          The loop stopped: {STOP_LABEL[pkg.stopped] ?? pkg.stopped}.
          {pkg.openIssueIds.length > 0 && <> Open issues ({pkg.openIssueIds.length}): <span className="font-mono text-meta">{pkg.openIssueIds.join(', ')}</span>.</>}
          {' '}Decisions are recorded per revision; earlier ones are never overwritten.
        </p>
        {latest ? (
          <details className="border-t border-line-2 pt-2">
            <summary className="cursor-pointer text-meta font-semibold text-ink-2">Change decision</summary>
            <div className="mt-2 grid gap-2.5">{controls(false)}</div>
          </details>
        ) : controls(true)}
        {error && <p role="alert" className="m-0 text-bad">{error}</p>}
        {findings.length > 0 && <FindingList findings={findings} />}
        {detail.reviews.length > 0 && <History reviews={detail.reviews} />}
      </div>
    </Sheet>
  );
}

/** The state of the drawn revision: waiting, accepted or rejected, with the decision's comment. */
function Decision({ latest, revision }: { latest: Review | undefined; revision: number }) {
  const text = !latest ? 'Awaiting decision' : `${latest.decision === 'accept' ? 'Accepted' : 'Rejected'} · rev ${revision}`;
  return (
    <div>
      <h2 className={cx('m-0 flex items-center gap-2 text-head font-semibold tracking-[-0.01em]', latest?.decision === 'reject' && 'text-bad')}>
        {latest?.decision === 'accept' ? <span aria-hidden>✓</span> : <span aria-hidden className={cx('size-2.5 rounded-full', latest ? 'bg-bad' : 'bg-wait')} />}
        {text}
      </h2>
      {latest && <p className="m-0 mt-0.5 text-meta text-ink-2">{fmtTime(latest.reviewedAt) ?? latest.reviewedAt}{latest.comment ? ` · ${latest.comment}` : ''}</p>}
    </div>
  );
}

const History = ({ reviews }: { reviews: Review[] }) => (
  <details>
    <summary className="cursor-pointer text-meta font-semibold">History ({reviews.length})</summary>
    <ol className="m-0 mt-1.5 grid list-none gap-1.5 p-0">
      {[...reviews].reverse().map((r) => (
        <li key={r.id} className="text-meta">
          <span className="font-mono text-tag text-muted">{r.id} · rev {r.revision} · {fmtTime(r.reviewedAt) ?? r.reviewedAt}</span>
          <span className="block">{r.decision}{r.comment ? `: ${r.comment}` : ''}</span>
        </li>
      ))}
    </ol>
  </details>
);
