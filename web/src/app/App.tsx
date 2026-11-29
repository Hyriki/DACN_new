import { useCallback, useEffect, useMemo, useState } from 'react';
import { Track } from '../layout/Track';
import { fmtRun } from '../pipeline/format';
import { buildTrack } from '../pipeline/track';
import { RunProvider } from '../run/context';
import { NewRunScreen } from '../screens/new-run/NewRunScreen';
import { Button, Spinner } from '../ui';
import { Header } from './Header';
import { NEW_RUN, navigate, parseHash, type Route } from './routes';
import { RunScreen } from './RunScreen';
import { useAppData } from './useAppData';

// The frame of every screen: the header, the track of the whole journey from an input to the
// deployment diagram, and under it one screen at a time. The address picks the screen
// (routes.ts); the new-run screen takes an input, every other screen belongs to a run (RunScreen.tsx).

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());
  const data = useAppData(route);
  const { cases, runs, runsLoaded, detail, job, external } = data;
  const { caseName, run } = route;
  const isNew = run === NEW_RUN;
  /** Requirements of the input on the new-run screen, for step 0 on the track. */
  const [newTotal, setNewTotal] = useState<number | null>(null);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // No case in the address: the first one, or the new-run screen when there is none.
  useEffect(() => {
    if (caseName || isNew || cases === null) return;
    navigate(cases[0] ? { caseName: cases[0].name, run: null, view: 'overview' } : { caseName: null, run: NEW_RUN, view: 'overview' });
  }, [caseName, isNew, cases]);

  // No run in the address: the latest finished run of the case, or the new-run screen when it has none.
  useEffect(() => {
    if (!caseName || run || !runsLoaded) return;
    const pick = runs.find((r) => r.state === 'done' && r.revision !== null) ?? runs[0];
    navigate({ caseName, run: pick?.run ?? NEW_RUN, view: 'overview' });
  }, [caseName, run, runs, runsLoaded]);

  const go = useCallback((view: string, rev?: number) => navigate({ caseName, run, view, ...(rev === undefined ? {} : { rev }) }), [caseName, run]);
  const newTrack = useMemo(() => buildTrack(null, 'new', newTotal), [newTotal]);
  const busy = external ? `run-case ${external} đang chạy ngoài UI; chờ nó xong mới chạy được run mới.`
    : job ? `Đang có job chạy: ${job.caseName} · ${fmtRun(job.runId)}.`
    : null;

  return (
    <div className="flex h-full min-h-[560px] flex-col">
      <Header route={route} cases={cases ?? []} runs={runs} state={detail?.state ?? null} job={job} />
      {data.error && (
        <div role="alert" className="flex flex-none items-center justify-between gap-3 border-b border-bad bg-bad-soft px-4 py-2 text-bad sm:px-7">
          {data.error}
          <Button size="sm" variant="quiet" onClick={data.clearError}>Đóng</Button>
        </div>
      )}
      {external && !isNew && (
        <div className="flex-none border-b border-wait bg-wait-soft px-4 py-2 text-ink sm:px-7">
          run-case <code className="font-mono">{external}</code> đang chạy ngoài UI; chờ nó xong mới chạy được run mới.
        </div>
      )}

      {isNew ? (
        <>
          <Track model={newTrack} onPick={() => undefined} />
          <NewRunScreen cases={cases ?? []} caseName={caseName} busy={busy} onTotal={setNewTotal} refresh={data.refreshLists}
            onStarted={(startedCase, startedRun) => navigate({ caseName: startedCase, run: startedRun, view: 'overview' })} />
        </>
      ) : detail && caseName && run ? (
        <RunProvider key={`${caseName}/${run}`} caseName={caseName} run={run} detail={detail} reload={data.reload} go={go}>
          <RunScreen view={route.view} rev={route.rev} />
        </RunProvider>
      ) : (
        <div className="grid flex-1 place-content-center p-10 text-ink-2"><span className="inline-flex items-center gap-2"><Spinner />Đang tải…</span></div>
      )}
    </div>
  );
}
