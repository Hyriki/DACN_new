import { useState } from 'react';
import type { IntegrationFinding, Resolution, ResolutionKind } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, cx, INPUT } from '../../ui';
import { ATAM } from './labels';
import type { IntegrationState } from './useIntegration';

const SEVERITY: Record<string, string> = {
  blocking: 'border-bad bg-bad text-white',
  warning: 'border-wait text-wait',
  info: 'border-rule text-ink-2',
};
const RESOLUTION: Record<ResolutionKind, string> = { resolved_by_change: 'resolved by a change upstream', accepted_outstanding: 'kept as outstanding' };

interface Props {
  finding: IntegrationFinding;
  resolution: Resolution | undefined;
  integration: IntegrationState;
  /** False while the result is STALE or a run is going: no resolution can be recorded. */
  editable: boolean;
}

/** One finding with its ATAM label, the suggested bridge, its current resolution and a form to resolve it. */
export function FindingRow({ finding: f, resolution, integration, editable }: Props) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const busy = integration.busy === 'resolve';
  const error = integration.error?.action === 'resolve' && integration.error.findingId === f.id ? integration.error : null;

  const send = async (kind: ResolutionKind) => {
    if (await integration.resolve(f.id, kind, comment)) {
      setComment('');
      setOpen(false);
    }
  };

  return (
    <li className="grid gap-1 bg-sheet px-3.5 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className={cx('rounded-[2px] border px-1.5 font-mono text-tag uppercase', SEVERITY[f.severity])}>{f.severity}</span>
        <code className="font-mono text-tag font-semibold">{f.id}</code>
        <code className="font-mono text-tag font-medium">{f.ruleId}</code>
        <span className="rounded-[2px] bg-wash px-1.5 font-mono text-tag text-ink-2">{ATAM[f.atamKind]}</span>
        {f.recordId && <code className="font-mono text-tag text-muted">{f.recordId}</code>}
      </div>
      <span className="text-ink-2">{f.message}</span>
      {f.bridge && <span className="text-meta"><b>Suggested bridge:</b> {f.bridge} <span className="text-muted">(a bridge component goes back to 4.3 step 7)</span></span>}
      {resolution && (
        <span className="text-meta text-accent">
          {resolution.id} · {RESOLUTION[resolution.resolution]}{resolution.comment ? `: ${resolution.comment}` : ''} <span className="text-muted">· {fmtTime(resolution.resolvedAt) ?? ''}</span>
        </span>
      )}
      {editable && f.severity !== 'info' && !open && (
        <span><Button size="sm" variant="quiet" onClick={() => setOpen(true)}>{resolution ? 'Change resolution' : 'Resolve'}</Button></span>
      )}
      {open && (
        <div className="grid gap-1.5 rounded-[2px] border border-line-2 p-2">
          <textarea aria-label={`Comment on ${f.id}`} rows={2} className={INPUT} placeholder="Comment (required to keep it outstanding: why it is acceptable)"
            value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void send('resolved_by_change')}>Resolved by a change upstream</Button>
            {f.severity !== 'blocking' && (
              <Button size="sm" disabled={busy || comment.trim() === ''} onClick={() => void send('accepted_outstanding')}>Keep as outstanding</Button>
            )}
            <Button size="sm" variant="quiet" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
          {error && <p role="alert" className="m-0 text-meta text-bad">{error.message}</p>}
        </div>
      )}
    </li>
  );
}
