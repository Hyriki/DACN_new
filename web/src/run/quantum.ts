import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { QuantumStatus } from '../api/types';
import { useRun } from './context';

// GET .../quantum for the run on screen. The run detail does not carry stage 4.5, but the track (4.5 and 4.6
// stations) and the 4.5 and 4.6 screens all read it, so app/RunScreen.tsx holds it once and passes it down.
// Fetched when the run has a model and again when its revision or reviews change; the 4.5 screen replaces
// it with the status every action answers with.

export interface QuantumData {
  status: QuantumStatus | null;
  loadError: string | null;
  set: (status: QuantumStatus) => void;
  refresh: () => Promise<void>;
}

export function useQuantumStatus(): QuantumData {
  const { caseName, run, detail } = useRun();
  const [status, setStatus] = useState<QuantumStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const revision = detail.model?.revision ?? null;
  const reviews = detail.reviews.length;
  const ready = revision !== null && detail.state !== 'running';

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.quantum(caseName, run));
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [caseName, run]);

  useEffect(() => {
    let live = true;
    setStatus(null);
    if (!ready) return;
    api.quantum(caseName, run)
      .then((next) => { if (live) { setStatus(next); setLoadError(null); } })
      .catch((cause: unknown) => { if (live) setLoadError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { live = false; };
  }, [caseName, run, ready, revision, reviews]);

  return { status, loadError, set: setStatus, refresh };
}
