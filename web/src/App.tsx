import { useCallback, useEffect, useState } from 'react';
import { api, type CaseBrief, type Job, type RunBrief, type RunDetail } from './api';
import { RunProvider } from './context';
import { Overview } from './Overview';
import { Rail } from './Rail';
import { CharacteristicsStep } from './steps/CharacteristicsStep';
import { ClarifyStep } from './steps/ClarifyStep';
import { ComponentsStep } from './steps/ComponentsStep';
import { InputStep } from './steps/InputStep';
import { InteractionsStep } from './steps/InteractionsStep';
import { MappingStep } from './steps/MappingStep';
import { RenderStep } from './steps/RenderStep';
import { RestructureStep } from './steps/RestructureStep';
import { ReviewStep } from './steps/ReviewStep';
import { WorkflowsStep } from './steps/WorkflowsStep';
import { Button, cx, DISPLAY, StateBadge } from './ui';

// Shell: top bar (case, run, new run, theme), pipeline rail, and the page of the selected step.
// Route in the hash: #/<case>/<run>/<step>/<rev>, so a reload or a shared link keeps the view.

interface Route { caseName: string | null; run: string | null; step: string; rev?: number }

const parseHash = (): Route => {
  const [caseName, run, step, rev] = window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { caseName: caseName || null, run: run || null, step: step || 'overview', ...(rev ? { rev: Number(rev.replace('rev-', '')) } : {}) };
};
const toHash = (r: Route) => '/' + [r.caseName, r.run, r.step === 'overview' ? null : r.step, r.rev === undefined ? null : `rev-${r.rev}`].filter((x) => x !== null && x !== undefined).map((x) => encodeURIComponent(String(x))).join('/');

const readTheme = (): string | null => {
  try {
    return localStorage.getItem('theme');
  } catch {
    return null;
  }
};

export function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [cases, setCases] = useState<CaseBrief[]>([]);
  const [runs, setRuns] = useState<RunBrief[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [external, setExternal] = useState<string | null>(null);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [useCache, setUseCache] = useState(false);
  const [theme, setTheme] = useState<string | null>(readTheme);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    try {
      if (theme) localStorage.setItem('theme', theme);
      else localStorage.removeItem('theme');
    } catch {
      /* private window: theme is not remembered */
    }
  }, [theme]);

  const navigate = useCallback((r: Route) => {
    window.location.hash = toHash(r);
  }, []);

  const refreshLists = useCallback(async () => {
    try {
      const c = await api.cases();
      setCases(c.cases);
      setJob(c.job);
      setExternal(c.external);
      if (route.caseName) setRuns((await api.runs(route.caseName)).runs);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [route.caseName]);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  // No case chosen: open the first one. No run chosen: open the latest finished run of the case.
  useEffect(() => {
    if (!route.caseName && cases.length > 0) navigate({ caseName: cases[0]!.name, run: null, step: 'overview' });
  }, [route.caseName, cases, navigate]);
  useEffect(() => {
    if (route.caseName && !route.run && runs.length > 0) {
      const pick = runs.find((r) => r.state === 'done' && r.revision !== null) ?? runs[0]!;
      navigate({ caseName: route.caseName, run: pick.run, step: 'overview' });
    }
  }, [route.caseName, route.run, runs, navigate]);

  const loadDetail = useCallback(async () => {
    if (!route.caseName || !route.run) {
      setDetail(null);
      return;
    }
    try {
      setDetail(await api.run(route.caseName, route.run));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [route.caseName, route.run]);

  useEffect(() => {
    setDetail(null);
    void loadDetail();
  }, [loadDetail]);

  const busy = job !== null || external !== null || detail?.state === 'running';
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => {
      void loadDetail();
      void refreshLists();
    }, 2500);
    return () => clearInterval(t);
  }, [busy, loadDetail, refreshLists]);

  const reload = useCallback(async () => {
    await loadDetail();
    await refreshLists();
  }, [loadDetail, refreshLists]);

  const go = useCallback((step: string, rev?: number) => navigate({ caseName: route.caseName, run: route.run, step, ...(rev === undefined ? {} : { rev }) }), [navigate, route.caseName, route.run]);

  const startRun = async () => {
    if (!route.caseName) return;
    try {
      const { run } = await api.startRun(route.caseName, useCache);
      await refreshLists();
      navigate({ caseName: route.caseName, run, step: '1-clarify' });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const currentCase = cases.find((c) => c.name === route.caseName);
  const nextTheme = theme === 'dark' ? 'light' : theme === 'light' ? null : 'dark';

  return (
    <div className="flex min-h-screen flex-col">
      {/* One row at lg and up, fixed to the `header` spacing token the rail offsets by; below lg it wraps and scrolls away. */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b-[3px] border-enamel bg-relay px-4 py-2.5 text-relay-ink sm:px-[22px] lg:sticky lg:top-0 lg:h-header lg:flex-nowrap lg:py-0">
        <div className="flex flex-none items-center gap-3">
          <span aria-hidden className="grid size-10 place-items-center rounded-lg border-2 border-enamel-track bg-socket">
            <svg viewBox="0 0 32 32" className="size-7 fill-none stroke-lamp-yellow stroke-[1.8]"><rect x="3" y="5" width="11" height="9" rx="2" className="fill-lamp-yellow/20" /><rect x="18" y="5" width="11" height="9" rx="2" className="fill-lamp-yellow/20" /><rect x="10.5" y="19" width="11" height="9" rx="2" className="fill-lamp-yellow/20" /><path d="M8.5 14v3h15v-3M16 17v2" /></svg>
          </span>
          <div className="lg:hidden xl:block">
            <b className="block font-display text-subheading font-bold uppercase leading-none tracking-[0.14em] text-white">Component Model Studio</b>
            <span className="mt-1 hidden font-display text-meta font-semibold uppercase tracking-[0.14em] text-relay-ink-2 sm:block">BA requirements → UML component diagram</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <Picker label="Case" className="flex-none">
            <select value={route.caseName ?? ''} onChange={(e) => navigate({ caseName: e.target.value, run: null, step: 'overview' })} className={SELECT}>
              {cases.map((c) => <option key={c.name} value={c.name}>{c.name} · {c.requirements} req</option>)}
            </select>
          </Picker>
          <Picker label="Run">
            <select value={route.run ?? ''} onChange={(e) => navigate({ caseName: route.caseName, run: e.target.value, step: 'overview' })} className={cx(SELECT, 'max-w-[340px]')}>
              {runs.map((r) => (
                <option key={r.run} value={r.run}>
                  {r.run.replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-\d+Z$/, '$1 $2:$3:$4')} · {r.state}{r.revision !== null ? ` · rev ${r.revision}` : ''}{r.decision ? ` · ${r.decision}` : ''}
                </option>
              ))}
            </select>
          </Picker>
          {detail && <StateBadge state={detail.state} />}
          <div className="flex flex-none items-center gap-2">
            <Button variant="signal" disabled={busy} onClick={startRun} title={external ? `run-case ${external} đang chạy ngoài UI` : job ? 'Đang có job chạy' : 'Chạy bước 0–1 với LLM thật'}>Chạy mới</Button>
            <label className="flex items-center gap-1.5 font-display text-meta font-semibold uppercase tracking-[0.12em] text-relay-ink-2">
              <input type="checkbox" checked={useCache} onChange={(e) => setUseCache(e.target.checked)} className="accent-lamp-yellow" /> cache
            </label>
          </div>
          {detail?.state === 'running' && <Button variant="ghost-dark" onClick={async () => { await api.stopJob(); await reload(); }}>Dừng</Button>}
          <Button variant="ghost-dark" className="!px-3 !tracking-normal" onClick={() => setTheme(nextTheme)} title={`Giao diện: ${theme ?? 'theo hệ thống'}`} aria-label="Đổi giao diện sáng/tối">
            {theme === 'dark' ? '☾' : theme === 'light' ? '☀' : '◐'}
          </Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 bg-lamp-red px-[22px] py-2.5 text-meta text-white">
          {error}<Button variant="ghost-dark" size="sm" onClick={() => setError(null)}>Đóng</Button>
        </div>
      )}
      {external && <div className="bg-lamp-yellow px-[22px] py-2.5 text-meta text-enamel">run-case <code className="font-mono">{external}</code> đang chạy ngoài UI; chờ nó xong mới chạy được run mới.</div>}

      {detail && route.caseName && route.run ? (
        <RunProvider caseName={route.caseName} run={route.run} detail={detail} reload={reload} go={go}>
          <div className="grid flex-1 md:grid-cols-[292px_minmax(0,1fr)]">
            <Rail current={route.step} {...(route.rev === undefined ? {} : { rev: route.rev })} />
            <main key={`${route.step}-${route.rev ?? ''}`} className="grid min-w-0 max-w-[1500px] animate-enter content-start gap-5 px-4 pb-12 pt-4 sm:px-8 sm:pb-[72px] sm:pt-7">
              <Page step={route.step} rev={route.rev} />
            </main>
          </div>
        </RunProvider>
      ) : (
        <div className="grid flex-1 place-content-center gap-2.5 p-10 text-center text-ink-2">
          <h1 className={cx(DISPLAY, 'text-title text-ink')}>{currentCase?.title ?? 'Component Model Studio'}</h1>
          <p>{runs.length === 0 && currentCase ? 'Case này chưa có run. Bấm “Chạy mới” để chạy bước 0–1 với LLM thật.' : 'Đang tải…'}</p>
        </div>
      )}
    </div>
  );
}

// The select drops its own outline and arrow; the Picker around it shows the focus ring and a
// chevron in reserved right padding, so a long value is cut before the arrow, never under it.
const SELECT = 'min-w-0 max-w-[230px] cursor-pointer appearance-none truncate border-0 bg-transparent py-1.5 pl-2.5 pr-8 font-mono text-meta text-white focus:outline-none';

function Picker({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cx('relative flex min-w-0 items-center overflow-hidden rounded-md border border-relay-line bg-socket focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-lamp-yellow', className)}>
      <span className="flex-none border-r border-relay-line px-2.5 py-1.5 font-display text-meta font-bold uppercase tracking-[0.14em] text-lamp-yellow">{label}</span>
      {children}
      <svg aria-hidden viewBox="0 0 12 12" className="pointer-events-none absolute right-2.5 size-3 fill-none stroke-relay-ink-2 stroke-2"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </label>
  );
}

function Page({ step, rev }: { step: string; rev?: number }) {
  const r = rev ?? 0;
  switch (step) {
    case '0-input': return <InputStep />;
    case '1-clarify': return <ClarifyStep />;
    case '2-workflows': return <WorkflowsStep />;
    case '3-components': return <ComponentsStep />;
    case '4-mapping': return <MappingStep />;
    case '5-interactions': return <InteractionsStep rev={r} />;
    case '6-characteristics': return <CharacteristicsStep rev={r} />;
    case '7-restructure': return <RestructureStep rev={r} />;
    case '8-render': return <RenderStep />;
    case '9-review': return <ReviewStep />;
    default: return <Overview />;
  }
}
