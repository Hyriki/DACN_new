import { useState } from 'react';
import type { DeploymentStatus } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, cx, INPUT, Sheet, Spinner } from '../../ui';
import type { DeploymentApi } from './useDeployment';

/** Approve or reject the current deployment model; approving with open items records it as provisional. Append-only. */
export function DeploymentDecisionPanel({ status, deployment }: { status: DeploymentStatus; deployment: DeploymentApi }) {
  const [comment, setComment] = useState('');
  const busy = deployment.busy !== null || deployment.running;
  const blocking = status.findings.some((f) => f.severity === 'blocking');
  const warnings = status.findings.filter((f) => f.severity === 'warning').length;
  const error = deployment.error?.action === 'decision' ? deployment.error : null;

  const send = async (decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED') => {
    if (await deployment.decide(decision, comment.trim())) setComment('');
  };

  return (
    <Sheet strip={['Decision', status.decisions.length ? `${status.decisions.length} recorded` : 'none yet']}>
      <div className="grid gap-2.5 px-3.5 py-3">
        {status.stale && <p className="m-0 text-meta text-wait">The model is STALE: its input changed. Compute it again before deciding.</p>}
        {!status.stale && warnings > 0 && <p className="m-0 text-meta text-wait">{warnings} warning(s) are open; an approval now is recorded as provisional.</p>}
        <textarea aria-label="Comment on the deployment decision" rows={2} className={INPUT} placeholder="Comment (required to reject: what must change)"
          value={comment} maxLength={4000} onChange={(e) => setComment(e.target.value)} />
        <div className="flex gap-2">
          <Button variant="accent" className="flex-1" disabled={busy || blocking || status.stale} onClick={() => void send('HUMAN_APPROVED')}>
            {deployment.busy === 'decision' ? <Spinner /> : null}Approve
          </Button>
          <Button className="flex-1" disabled={busy || status.stale || comment.trim() === ''} onClick={() => void send('HUMAN_REJECTED')}>Reject</Button>
        </div>
        {error && <p role="alert" className="m-0 text-meta text-bad">{error.message}</p>}
        {status.decisions.length > 0 && (
          <ol className="m-0 grid list-none gap-1.5 border-t border-line-2 p-0 pt-2">
            {[...status.decisions].reverse().map((d) => (
              <li key={d.id} className="text-meta">
                <span className="font-mono text-tag text-muted">{d.id} · {fmtTime(d.decidedAt) ?? d.decidedAt} · model {d.modelDigest.slice(0, 8)}{d.current ? '' : ' · not current'}</span>
                <span className={cx('block', d.decision === 'HUMAN_REJECTED' && 'text-bad')}>
                  {d.decision === 'HUMAN_APPROVED' ? (d.provisional ? 'Approved (provisional)' : 'Approved') : 'Rejected'}{d.comment ? `: ${d.comment}` : ''}
                </span>
                {d.outstanding.length > 0 && <span className="block text-ink-2">Open: {d.outstanding.join('; ')}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}
