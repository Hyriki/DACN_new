import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { CaseBrief, Job, RunBrief, RunDetail } from '../api/types';
import { isRunId, type Route } from './routes';

// Everything the frame loads from the server for the address on screen: the cases, the runs of
// the chosen case, the chosen run, and whether a job is running. While something runs, all of it
// is polled.

const POLL_MS = 2500;

export interface AppData {
  /** Null until the first answer from the server. */
  cases: CaseBrief[] | null;
  /** Runs of the case in the address; empty while they load. */
  runs: RunBrief[];
  /** True once the runs of the case in the address have arrived. */
  runsLoaded: boolean;
  /** The run in the address; null while it loads, and on the new-run and history screens. */
  detail: RunDetail | null;
  /** The job the UI server is running, if any. */
  job: Job | null;
  /** A run-case started outside the UI that is still running, as "<case>/<run>". */
  external: string | null;
  /** A job runs on the server; `job` is null when it belongs to another user. */
  serverBusy: boolean;
  error: string | null;
  clearError: () => void;
  /** Reloads the lists (after a case was added). */
  refreshLists: () => Promise<void>;
  /** Reloads the run and the lists (after an answer or a review was sent). */
  reload: () => Promise<void>;
}

export function useAppData(route: Route): AppData {
  const [cases, setCases] = useState<CaseBrief[] | null>(null);
  const [runs, setRuns] = useState<{ caseName: string; list: RunBrief[] } | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [external, setExternal] = useState<string | null>(null);
  const [serverBusy, setServerBusy] = useState(false);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { caseName, run } = route;

  const refreshLists = useCallback(async () => {
    try {
      const c = await api.cases();
      setCases(c.cases);
      setJob(c.job);
      setExternal(c.external);
      setServerBusy(c.busy === true);
      if (caseName) setRuns({ caseName, list: (await api.runs(caseName)).runs });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [caseName]);

  const loadDetail = useCallback(async () => {
    if (!caseName || !isRunId(run)) {
      setDetail(null);
      return;
    }
    try {
      setDetail(await api.run(caseName, run));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [caseName, run]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  useEffect(() => {
    setDetail(null);
    void loadDetail();
  }, [loadDetail]);

  const busy = job !== null || external !== null || serverBusy || detail?.state === 'running';
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      void loadDetail();
      void refreshLists();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [busy, loadDetail, refreshLists]);

  const reload = useCallback(async () => {
    await loadDetail();
    await refreshLists();
  }, [loadDetail, refreshLists]);

  const forThisCase = runs?.caseName === caseName;
  return {
    cases,
    runs: forThisCase ? runs.list : [],
    runsLoaded: forThisCase,
    detail,
    job,
    external,
    serverBusy,
    error,
    clearError: () => setError(null),
    refreshLists,
    reload,
  };
}
