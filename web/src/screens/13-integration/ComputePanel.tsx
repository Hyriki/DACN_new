import type { IntegrationStatus } from '../../api/types';
import { Button, Sheet, Spinner } from '../../ui';
import type { IntegrationState } from './useIntegration';

/** Computes the integration (again), says why it cannot, and sums up the last result: reflexion counts and notes. */
export function ComputePanel({ status, integration }: { status: IntegrationStatus; integration: IntegrationState }) {
  const out = status.output;
  const error = integration.error?.action === 'compute' ? integration.error : null;
  const busy = integration.busy === 'compute' || integration.running;
  return (
    <Sheet strip={['Compute', out ? (status.stale ? 'STALE' : 'current') : 'not yet']}>
      <div className="grid gap-2 px-3.5 py-3 text-meta">
        <p className="m-0 text-ink-2">
          Reads the confirmed 4.5 quanta and reviewed problem, the 4.6 decision, the accepted model, steps 4–6 and the input. Code only, no LLM.
        </p>
        {status.reason && <p className="m-0 text-wait">{status.reason}</p>}
        <Button variant={out && !status.stale ? 'outline' : 'accent'} disabled={busy || !!status.reason} onClick={() => void integration.compute()}>
          {integration.busy === 'compute' ? <Spinner /> : null}{out ? 'Compute again' : 'Compute the integration'}
        </Button>
        {error && <p role="alert" className="m-0 text-bad">{error.message}</p>}
        {out && (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-line-2 pt-2">
            <dt className="text-muted">Convergent</dt><dd className="m-0 font-mono text-tag">{out.reflexion.convergent.join(', ') || '–'}</dd>
            <dt className="text-muted">Divergent</dt><dd className="m-0 font-mono text-tag">{out.reflexion.divergent.join(', ') || '–'}</dd>
            <dt className="text-muted">Absent</dt><dd className="m-0 font-mono text-tag">{out.reflexion.absent.join(', ') || '–'}</dd>
            <dt className="text-muted">External</dt>
            <dd className="m-0">{out.externalSystems.map((e) => `${e.componentId} ${e.name} (${e.quantumIds.join(', ') || 'no quantum'})`).join('; ') || '–'}</dd>
          </dl>
        )}
        {out?.notes.map((n, i) => <p key={i} className="m-0 text-ink-2">{n}</p>)}
      </div>
    </Sheet>
  );
}
