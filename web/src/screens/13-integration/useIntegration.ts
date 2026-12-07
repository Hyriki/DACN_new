import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { IntegrationStatus, ResolutionKind } from '../../api/types';
import { useRun } from '../../run/context';
import type { StageData } from '../../run/stage-status';

// Stage 4.7 actions on GET .../integration, which app/RunScreen.tsx holds (run/stage-status.ts) so the track follows.
// Opening the screen fetches it again (or joins the fetch the track already asked for); each action answers with
// the new status, which replaces the held one, and `onChanged` lets 4.8 (which reads 4.7) fetch again. The server
// computes at once, no polling.

export type IntegrationAction = 'compute' | 'resolve' | 'decision';

/** A refused or failed action: which one (and which finding), the server's message and its HTTP status (409: refused). */
export interface ActionError { action: IntegrationAction; findingId?: string; message: string; status: number | null }

export function useIntegration(data: StageData<IntegrationStatus>, onChanged: () => void) {
  const { caseName, run, detail } = useRun();
  const [busy, setBusy] = useState<IntegrationAction | null>(null);
  const [error, setError] = useState<ActionError | null>(null);
  const { status, loadError, set, open } = data;

  useEffect(() => { void open(); }, [open]);

  const act = useCallback(async (action: IntegrationAction, call: () => Promise<IntegrationStatus>, findingId?: string): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      set(await call());
      onChanged();
      return true;
    } catch (cause) {
      setError({ action, findingId, message: cause instanceof Error ? cause.message : String(cause), status: cause instanceof ApiError ? cause.status : null });
      return false;
    } finally {
      setBusy(null);
    }
  }, [set, onChanged]);

  const compute = () => act('compute', () => api.computeIntegration(caseName, run));
  const resolve = (findingId: string, resolution: ResolutionKind, comment: string) =>
    act('resolve', () => api.resolveIntegration(caseName, run, { findingId, resolution, comment }), findingId);
  const decide = (decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED', comment: string) => act('decision', () => api.decideIntegration(caseName, run, { decision, comment }));

  return { status, loadError, busy, error, compute, resolve, decide, running: detail.state === 'running' };
}

export type IntegrationState = ReturnType<typeof useIntegration>;
