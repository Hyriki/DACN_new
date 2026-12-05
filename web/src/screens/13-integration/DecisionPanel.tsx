import { useState } from 'react';
import type { IntegrationStatus } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, cx, INPUT, Sheet, Spinner } from '../../ui';
import type { IntegrationState } from './useIntegration';

/** The architect's decision on the whole integration result; append-only, locked to the input it was made on. */
export function DecisionPanel({ status, integration }: { status: IntegrationStatus; integration: IntegrationState }) {
  const [comment, setComment] = useState('');
  const resolved = new Set(status.resolutions.filter((r) => r.current).map((r) => r.findingId));
  const blocking = status.findings.filter((f) => f.severity === 'blocking').length + (status.staleFinding ? 1 : 0);
  const warnings = status.findings.filter((f) => f.severity === 'warning');
  const open = warnings.filter((f) => !resolved.has(f.id)).length;
  const provisional = warnings.length > 0 || !!status.output?.provisional;
  const busy = integration.busy === 'decision' || integration.running;
  const error = integration.error?.action === 'decision' ? integration.error : null;

  const send = async (decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED') => {
    if (await integration.decide(decision, comment)) setComment('');
  };

  return (
    <Sheet strip={['Decision', status.decisions.length ? `${status.decisions.length} recorded` : 'none yet']}>
      <div className="grid gap-2.5 px-3.5 py-3">
        {blocking > 0 && <p className="m-0 text-meta text-bad">{blocking} blocking finding(s): approval is refused until they are resolved upstream and the result is computed again.</p>}
        {blocking === 0 && open > 0 && <p className="m-0 text-meta text-wait">{open} warning(s) are neither resolved nor kept as outstanding (PFR-07).</p>}
        {blocking === 0 && open === 0 && provisional && <p className="m-0 text-meta text-wait">An approval now is provisional: {warnings.length} outstanding item(s){status.output?.provisional ? ', no approved 4.6 style' : ''}.</p>}
        <textarea aria-label="Comment on the integration decision" rows={2} className={INPUT} placeholder="Comment (required to reject, and for a provisional approval)"
          value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="flex gap-2">
          <Button variant="accent" className="flex-1" disabled={busy || blocking > 0 || open > 0 || status.stale} onClick={() => void send('HUMAN_APPROVED')}>
            {integration.busy === 'decision' ? <Spinner /> : null}Approve{provisional ? ' (provisional)' : ''}
          </Button>
          <Button className="flex-1" disabled={busy || comment.trim() === '' || status.stale} onClick={() => void send('HUMAN_REJECTED')}>Reject</Button>
        </div>
        {error && <p role="alert" className="m-0 text-meta text-bad">{error.message}</p>}
        {status.decisions.length > 0 && (
          <ol className="m-0 grid list-none gap-1.5 border-t border-line-2 p-0 pt-2">
            {[...status.decisions].reverse().map((d) => (
              <li key={d.id} className={cx('text-meta', !d.current && 'opacity-60')}>
                <span className="font-mono text-tag text-muted">{d.id} · {fmtTime(d.decidedAt) ?? d.decidedAt} · proposal {d.proposalHash.slice(0, 8)}{d.current ? '' : ' · STALE'}</span>
                <span className={cx('block', d.decision === 'HUMAN_REJECTED' && 'text-bad')}>
                  {d.decision === 'HUMAN_APPROVED' ? `Approved${d.provisional ? ` (provisional, ${d.outstandingFindingIds.length} outstanding)` : ''}` : 'Rejected'}{d.comment ? `: ${d.comment}` : ''}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}
