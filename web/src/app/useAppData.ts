import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { CaseBrief, Job, RunBrief, RunDetail } from '../api/types';
import { useLatest } from '../ui/latest';
import { usePolling } from '../ui/usePolling';
import { isNotFound, pageKey, runKey, shownError, shownFor, type Keyed, type PageError } from './route-data';
import type { Route } from './routes';

// Everything the frame loads from the server for the address on screen: the cases, the runs of
// the chosen case, the chosen run, and whether a job is running. Each is stored with the address
// it was loaded for and shown only for that address (route-data.ts); answers that come back out
// of order are dropped (ui/latest.ts). While the user's own job runs, all of it is polled; while
// someone else's runs, only the case list, slowly, to learn when the server is free again.

const OWN_POLL = { everyMs: 2500, maxMs: 30_000 };
const BUSY_POLL = { everyMs: 10_000, maxMs: 60_000 };

export interface AppData {
  /** Null until the first answer from the server. */
  cases: CaseBrief[] | null;
  /** Runs of the case in the address; empty while they load. */
  runs: RunBrief[];
  /** True once the runs of the case in the address have arrived. */
  runsLoaded: boolean;
  /** The run in the address; null while it loads, and on the new-run and history screens. */
  detail: RunDetail | null;
  /** The case or the run in the address does not exist (or is not the user's). */
  missing: 'case' | 'run' | null;
  /** The job the UI server is running, if any. */
  job: Job | null;
  /** A run-case started outside the UI that is still running, as "<case>/<run>". */
  external: string | null;
  /** A job runs on the server; `job` is null when it belongs to another user. */
  serverBusy: boolean;
  /** The last failure on the page in the address, unless the user closed it. */
  error: string | null;
  clearError: () => void;
  /** Reloads the lists (after a case was added). */
  refreshLists: () => Promise<void>;
  /** Reloads the run and the lists (after an answer or a review was sent). */
  reload: () => Promise<void>;
}

const quiet = (p: Promise<void>) => p.catch(() => undefined);

export function useAppData(route: Route): AppData {
  const { caseName, run } = route;
  const [cases, setCases] = useState<CaseBrief[] | null>(null);
  const [server, setServer] = useState<{ job: Job | null; external: string | null; busy: boolean }>({ job: null, external: null, busy: false });
  const [runs, setRuns] = useState<Keyed<RunBrief[]> | null>(null);
  const [detail, setDetail] = useState<Keyed<RunDetail> | null>(null);
  const [error, setError] = useState<PageError | null>(null);
  const [closed, setClosed] = useState<PageError | null>(null);
  const casesSeq = useLatest();
  const runsSeq = useLatest();
  const detailSeq = useLatest();
  const page = pageKey(caseName, run);
  const pageNow = useRef(page);
  useLayoutEffect(() => {
    pageNow.current = page;
  }, [page]);

  const fail = useCallback((key: string, cause: unknown) => setError({ key, message: (cause as Error).message }), []);

  const loadCases = useCallback(async () => {
    const apply = casesSeq.begin();
    const key = pageNow.current;
    try {
      const c = await api.cases();
      apply(() => {
        setCases(c.cases);
        setServer({ job: c.job, external: c.external, busy: c.busy === true });
      });
    } catch (cause) {
      apply(() => fail(key, cause));
      throw cause;
    }
  }, [casesSeq, fail]);

  const loadRuns = useCallback(async () => {
    if (!caseName) return;
    const apply = runsSeq.begin();
    const key = pageNow.current;
    try {
      const { runs: list } = await api.runs(caseName);
      apply(() => setRuns({ key: caseName, value: list, missing: false }));
    } catch (cause) {
      apply(() => (isNotFound(cause) ? setRuns({ key: caseName, value: null, missing: true }) : fail(key, cause)));
      throw cause;
    }
  }, [caseName, runsSeq, fail]);

  const loadDetail = useCallback(async () => {
    const key = runKey(caseName, run);
    if (!caseName || !key) return;
    const apply = detailSeq.begin();
    try {
      const value = await api.run(caseName, run!);
      apply(() => setDetail({ key, value, missing: false }));
    } catch (cause) {
      apply(() => (isNotFound(cause) ? setDetail({ key, value: null, missing: true }) : fail(pageKey(caseName, run), cause)));
      throw cause;
    }
  }, [caseName, run, detailSeq, fail]);

  // The case list (and whether a job runs) again whenever the case changes.
  useEffect(() => {
    void quiet(loadCases());
  }, [loadCases, caseName]);
  useEffect(() => {
    void quiet(loadRuns());
  }, [loadRuns]);
  useEffect(() => {
    void quiet(loadDetail());
  }, [loadDetail]);

  const shownRuns = shownFor(runs, caseName);
  const shownDetail = shownFor(detail, runKey(caseName, run));
  const ownRunning = server.job !== null || shownDetail?.value?.state === 'running';
  usePolling(async () => {
    await Promise.all([loadDetail(), loadCases(), loadRuns()]);
  }, ownRunning, OWN_POLL);
  usePolling(loadCases, !ownRunning && (server.busy || server.external !== null), BUSY_POLL);

  const refreshLists = useCallback(async () => {
    await Promise.all([quiet(loadCases()), quiet(loadRuns())]);
  }, [loadCases, loadRuns]);

  const reload = useCallback(async () => {
    await quiet(loadDetail());
    await refreshLists();
  }, [loadDetail, refreshLists]);

  return {
    cases,
    runs: shownRuns?.value ?? [],
    runsLoaded: shownRuns !== null && !shownRuns.missing,
    detail: shownDetail?.value ?? null,
    missing: shownRuns?.missing ? 'case' : shownDetail?.missing ? 'run' : null,
    job: server.job,
    external: server.external,
    serverBusy: server.busy,
    error: shownError(error, closed, page),
    clearError: () => setClosed(error),
    refreshLists,
    reload,
  };
}
