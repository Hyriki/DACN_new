import { useCallback, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { Finding, OptionLabel, QuantumStatus, RoundReviewBody } from '../../api/types';
import { useRun } from '../../run/context';
import type { QuantumData } from '../../run/quantum';

// Stage 4.5 actions. Each answers with the new status, which replaces the one app/RunScreen.tsx holds (so the
// track follows). One action at a time; the two LLM calls take 10–40 s and the server allows one model call
// at a time anyway.

export type QuantumAction = 'record' | 'partitions' | 'count' | 'surfaces' | 'guard' | 'select' | 'next';

/** A refused or failed action: which one, the server's message, and its HTTP status (409 refused, 502 provider, 503 unavailable). */
export interface QuantumActionError { action: QuantumAction; message: string; status: number | null }

export function useQuantum(data: QuantumData) {
  const { caseName, run, detail } = useRun();
  const [busy, setBusy] = useState<QuantumAction | null>(null);
  const [error, setError] = useState<QuantumActionError | null>(null);
  /** Findings of the last guard check (blocking, then warnings). */
  const [guardFindings, setGuardFindings] = useState<Finding[]>([]);
  const { set } = data;

  const act = useCallback(async (action: QuantumAction, call: () => Promise<QuantumStatus>): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      set(await call());
      return true;
    } catch (cause) {
      setError({ action, message: cause instanceof Error ? cause.message : String(cause), status: cause instanceof ApiError ? cause.status : null });
      return false;
    } finally {
      setBusy(null);
    }
  }, [set]);

  return {
    busy,
    error,
    guardFindings,
    /** A job of the run is running: nothing may change. */
    locked: busy !== null || detail.state === 'running',
    record: (body: RoundReviewBody) => act('record', () => api.quantumRound(caseName, run, body)),
    partitions: () => act('partitions', () => api.quantumPartitions(caseName, run)),
    count: () => act('count', () => api.quantumCount(caseName, run)),
    surfaces: () => act('surfaces', () => api.quantumSurfaces(caseName, run)),
    guard: (groups: string[][], baseOption: OptionLabel | null) => act('guard', async () => {
      const result = await api.quantumGuard(caseName, run, { groups, baseOption });
      setGuardFindings(result.findings);
      return result.status;
    }),
    select: (groups: string[][], actor: string, rationale: string) => act('select', () => api.quantumSelection(caseName, run, { groups, actor, rationale })),
    nextRound: (feedback: string) => act('next', () => api.quantumNextRound(caseName, run, feedback)),
  };
}

export type QuantumActions = ReturnType<typeof useQuantum>;
