import type { DeploymentStatus } from '../../api/types';
import { RecomputeButton } from '../../layout/RecomputeButton';
import { Sheet } from '../../ui';
import type { DeploymentApi } from './useDeployment';

/** Computes the deployment model (again) and says why it cannot: the same small sheet as the 4.7 compute panel. */
export function DeploymentComputePanel({ status, deployment }: { status: DeploymentStatus; deployment: DeploymentApi }) {
  const model = status.model;
  const error = deployment.error?.action === 'compute' ? deployment.error : null;
  const canCompute = status.accepted && status.integration.computed && !deployment.running;
  return (
    <Sheet strip={['Compute', model ? (status.stale ? 'STALE' : 'current') : 'not yet']}>
      <div className="grid gap-2 px-3.5 py-3 text-meta">
        <p className="m-0 text-ink-2">One LLM call reads the deployment facts from the requirements; the rest is code.</p>
        {status.reason && <p className="m-0 text-wait">{status.reason}</p>}
        {status.integration.note && <p className="m-0 text-ink-2">{status.integration.note}</p>}
        {status.stale && <p className="m-0 text-wait">The input changed since the last computation: the model is STALE.</p>}
        <span className="flex">
          <RecomputeButton first="Compute the deployment model" again={deployment.busy === 'compute' ? 'Reading deployment facts…' : 'Compute again (new LLM call)'}
            computed={!!model} stale={status.stale} decided={status.decisions.some((d) => d.current)}
            busy={deployment.busy === 'compute'} disabled={!canCompute || deployment.busy !== null}
            warning="A decision was made on this model. Computing again makes a new LLM call for the facts, replaces the model and starts its reviews and placement edits over; the decision will no longer count."
            onCompute={() => void deployment.compute()} />
        </span>
        {error && <p role="alert" className="m-0 text-bad">{error.message}</p>}
      </div>
    </Sheet>
  );
}
