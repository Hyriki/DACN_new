import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { IntegrationStatus, ResolutionKind } from '../../api/types';
import { useRun } from '../../run/context';

// Stage 4.7 data: GET .../integration when the screen opens and whenever the run's revision or reviews change,
// and the three actions. Each action answers with the new status; the server computes at once, no polling.

export type IntegrationAction = 'compute' | 'resolve' | 'decision';

/** A refused or failed action: which one (and which finding), the server's message and its HTTP status (409: refused). */
export interface ActionError { action: IntegrationAction; findingId?: string; message: string; status: number | null }

export function useIntegration() {
  const { caseName, run, detail } = useRun();
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<IntegrationAction | null>(null);
  const [error, setError] = useState<ActionError | null>(null);
  const revision = detail.model?.revision ?? null;
  const reviews = detail.reviews.length;

  useEffect(() => {
    let live = true;
    setLoadError(null);
    api.integration(caseName, run)
      .then((next) => { if (live) setStatus(next); })
      .catch((cause: unknown) => { if (live) setLoadError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { live = false; };
  }, [caseName, run, revision, reviews]);

  const act = useCallback(async (action: IntegrationAction, call: () => Promise<IntegrationStatus>, findingId?: string): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      setStatus(await call());
      return true;
    } catch (cause) {
      setError({ action, findingId, message: cause instanceof Error ? cause.message : String(cause), status: cause instanceof ApiError ? cause.status : null });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  const compute = () => act('compute', () => api.computeIntegration(caseName, run));
  const resolve = (findingId: string, resolution: ResolutionKind, comment: string) =>
    act('resolve', () => api.resolveIntegration(caseName, run, { findingId, resolution, comment }), findingId);
  const decide = (decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED', comment: string) => act('decision', () => api.decideIntegration(caseName, run, { decision, comment }));

  return { status, loadError, busy, error, compute, resolve, decide, running: detail.state === 'running' };
}

export type IntegrationState = ReturnType<typeof useIntegration>;
