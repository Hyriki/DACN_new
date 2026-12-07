import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { DeploymentStatus, IntegrationStatus, StyleStatus } from '../api/types';
import { useRun } from './context';

// GET .../integration (4.7) and GET .../deployment (4.8) for the run on screen. The run detail carries neither,
// but the track draws their stations from them, so app/RunScreen.tsx holds both once (like run/quantum.ts for
// 4.5) and passes them to the 4.7 and 4.8 screens, whose actions replace them with the status they answer with.
// Fetched when the run has a model, and again when its revision, its reviews or `stamp`
// (the 4.5 status, whose selection 4.7 reads) change; a screen calls refresh() when it opens.

export interface StageData<T> {
  status: T | null;
  loadError: string | null;
  set: (status: T) => void;
  refresh: () => Promise<void>;
}

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

function useStageStatus<T>(load: (caseName: string, run: string) => Promise<T>, stamp: unknown): StageData<T> {
  const { caseName, run, detail } = useRun();
  const key = `${caseName}/${run}`;
  const [state, setState] = useState<{ key: string; status: T | null; loadError: string | null }>({ key, status: null, loadError: null });
  const revision = detail.model?.revision ?? null;
  const reviews = detail.reviews.length;
  const ready = revision !== null;

  const fetchNow = useCallback(async (isLive: () => boolean = () => true) => {
    try {
      const status = await load(caseName, run);
      if (isLive()) setState({ key, status, loadError: null });
    } catch (cause) {
      if (isLive()) setState((s) => ({ key, status: s.key === key ? s.status : null, loadError: message(cause) }));
    }
  }, [load, caseName, run, key]);

  useEffect(() => {
    let live = true;
    if (ready) void fetchNow(() => live);
    else setState({ key, status: null, loadError: null });
    return () => { live = false; };
  }, [fetchNow, key, ready, revision, reviews, stamp]);

  const set = useCallback((status: T) => setState({ key, status, loadError: null }), [key]);
  const refresh = useCallback(() => (ready ? fetchNow() : Promise.resolve()), [fetchNow, ready]);
  // A status of another run (the address changed, the fetch has not answered yet) is not shown.
  const own = state.key === key;
  return { status: own ? state.status : null, loadError: own ? state.loadError : null, set, refresh };
}

export const useIntegrationStatus = (stamp: unknown) => useStageStatus<IntegrationStatus>(api.integration, stamp);
export const useDeploymentStatus = (stamp: unknown) => useStageStatus<DeploymentStatus>(api.deployment, stamp);
/** GET .../style, for the track's 4.6 station only (the 4.6 screen keeps its own, screens/12-style/useStyle.ts). */
export const useStyleStatus = (stamp: unknown) => useStageStatus<StyleStatus>(api.style, stamp);
