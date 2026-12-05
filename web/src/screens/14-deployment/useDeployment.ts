import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { DeploymentStatus, FactReviewBody, PlacementBody } from '../../api/types';
import { useRun } from '../../run/context';

// Stage 4.8 data: GET .../deployment when the screen opens and whenever the run's revision or reviews change,
// and the four actions. Each action answers with the new status; no polling (the facts call is in the request).

export type DeploymentAction = 'compute' | 'placement' | 'fact' | 'decision';

/** A refused or failed action: which one, the server's message, and its HTTP status (409: refused, 502: provider). */
export interface ActionError { action: DeploymentAction; message: string; status: number | null }

export function useDeployment() {
  const { caseName, run, detail } = useRun();
  const [status, setStatus] = useState<DeploymentStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<DeploymentAction | null>(null);
  const [error, setError] = useState<ActionError | null>(null);
  const revision = detail.model?.revision ?? null;
  const reviews = detail.reviews.length;

  useEffect(() => {
    let live = true;
    setLoadError(null);
    api.deployment(caseName, run)
      .then((next) => { if (live) setStatus(next); })
      .catch((cause: unknown) => { if (live) setLoadError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { live = false; };
  }, [caseName, run, revision, reviews]);

  const act = useCallback(async (action: DeploymentAction, call: () => Promise<DeploymentStatus>): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      setStatus(await call());
      return true;
    } catch (cause) {
      setError({ action, message: cause instanceof Error ? cause.message : String(cause), status: cause instanceof ApiError ? cause.status : null });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  return {
    status, loadError, busy, error, running: detail.state === 'running',
    compute: () => act('compute', () => api.computeDeployment(caseName, run)),
    place: (body: PlacementBody) => act('placement', () => api.placeDeployment(caseName, run, body)),
    reviewFact: (body: FactReviewBody) => act('fact', () => api.reviewDeploymentFact(caseName, run, body)),
    decide: (decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED', comment: string) => act('decision', () => api.decideDeployment(caseName, run, { decision, comment })),
    svgUrl: (version: string) => api.deploymentSvgUrl(caseName, run, version),
  };
}

export type DeploymentApi = ReturnType<typeof useDeployment>;
