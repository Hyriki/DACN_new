import { useCallback, useEffect, useState } from 'react';
import { api, type CaseBrief, type Job, type RunBrief, type RunDetail } from './api';
import { RunProvider } from './context';
import { stepMeta } from './meta';
import { ClarifySection, InputSection, WorkflowsSection } from './sections/Analysis';
import { Hero } from './sections/Hero';
import { LoopSection } from './sections/Loop';
import { ComponentsSection, MappingSection } from './sections/Modelling';
import { DiagramSection, ReviewSection } from './sections/Output';
import { WRAP } from './sections/Section';
import { TrackMap } from './sections/TrackMap';
import { Button, cx, DISPLAY } from './ui';

// One page per run, top to bottom, after the reference: a thin top bar (case, run, new run, theme),
// the opening statement, the track map of the whole run, then one section per step. The hash
// #/<case>/<run>/<step>/<rev-n> scrolls to a step (and picks the loop's revision), so a link keeps the view.

interface Route { caseName: string | null; run: string | null; step: string; rev?: number }

const parseHash = (): Route => {
  const [caseName, run, step, rev] = window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  return { caseName: caseName || null, run: run || null, step: step || 'overview', ...(rev ? { rev: Number(rev.replace('rev-', '')) } : {}) };
};
const toHash = (r: Route) => '/' + [r.caseName, r.run, r.step === 'overview' ? null : r.step, r.rev === undefined ? null : `rev-${r.rev}`].filter((x) => x !== null && x !== undefined).map((x) => encodeURIComponent(String(x))).join('/');

/** Light is the default (the reference is light); a stored choice wins. */
type Theme = 'light' | 'dark';
const readTheme = (): Theme => {
  try {
    return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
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
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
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

  // The loop band shows one revision at a time; a link to a loop step picks it, then the page scrolls there.
  const [loopRev, setLoopRev] = useState(0);
  useEffect(() => {
    if (route.rev !== undefined) setLoopRev(route.rev);
  }, [route.rev, route.run]);
  useEffect(() => {
    if (!detail || route.step === 'overview') return;
    const loop = stepMeta(route.step)?.loop;
    const id = loop ? `${route.step}-${route.rev ?? loopRev}` : route.step;
    const t = window.setTimeout(() => (document.getElementById(id) ?? (loop ? document.getElementById('loop') : null))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    return () => window.clearTimeout(t);
    // Scroll on navigation only, not on every poll of the run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.step, route.rev, detail === null]);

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

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b-[3px] border-enamel bg-relay text-relay-ink">
        <div className="mx-auto flex min-h-14 w-full max-w-[1180px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-8">
          <a href={route.caseName && route.run ? `#/${route.caseName}/${route.run}` : '#'} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 font-display text-subheading font-bold uppercase tracking-[0.16em] text-white no-underline">
            DACN <span aria-hidden className="text-lamp-red">✳</span>
            <span className="hidden text-meta font-semibold tracking-[0.16em] text-relay-ink-2 sm:inline">Component model studio</span>
          </a>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 font-mono text-meta">
            <Picker label="case">
              <select value={route.caseName ?? ''} onChange={(e) => navigate({ caseName: e.target.value, run: null, step: 'overview' })} className={SELECT}>
                {cases.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </Picker>
            <Picker label="@">
              <select value={route.run ?? ''} onChange={(e) => navigate({ caseName: route.caseName, run: e.target.value, step: 'overview' })} className={cx(SELECT, 'max-w-[300px]')}>
                {runs.map((r) => (
                  <option key={r.run} value={r.run}>
                    {r.run.replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-\d\d-\d+Z$/, '$1 $2:$3')} · {r.state}{r.revision !== null ? ` · rev ${r.revision}` : ''}{r.decision ? ` · ${r.decision}` : ''}
                  </option>
                ))}
              </select>
            </Picker>
            {detail?.state === 'running' && <Button variant="ghost-dark" size="sm" onClick={async () => { await api.stopJob(); await reload(); }}>Dừng</Button>}
            <Button variant="signal" size="sm" disabled={busy} onClick={startRun} title={external ? `run-case ${external} đang chạy ngoài UI` : job ? 'Đang có job chạy' : 'Chạy bước 0–1 với LLM thật'}>Chạy mới</Button>
            <label className="flex items-center gap-1.5 text-relay-ink-2" title="Dùng lại response LLM đã cache">
              <input type="checkbox" checked={useCache} onChange={(e) => setUseCache(e.target.checked)} className="accent-lamp-yellow" />cache
            </label>
            <div role="group" aria-label="Giao diện" className="flex rounded-full border border-relay-line p-0.5">
              {(['light', 'dark'] as const).map((t) => (
                <button key={t} onClick={() => setTheme(t)} aria-pressed={theme === t}
                  className={cx('rounded-full px-2.5 py-0.5 font-display font-bold uppercase tracking-[0.12em]', theme === t ? 'bg-lamp-white text-enamel' : 'text-relay-ink-2 hover:text-white')}>
                  {t === 'light' ? 'Sáng' : 'Tối'}
                </button>
              ))}
            </div>
          </div>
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
          <main className="flex-1">
            <div className={WRAP}>
              <Hero onPick={(id) => go(id)} />
              <TrackMap onPick={(key, rev) => go(key, rev)} />
              <div className="grid gap-28 py-28">
                <InputSection />
                <ClarifySection />
                <WorkflowsSection />
                <ComponentsSection />
                <MappingSection />
              </div>
            </div>
            <LoopSection rev={loopRev} setRev={(r) => go('5-interactions', r)} />
            <div className={WRAP}>
              <div className="grid gap-28 py-28">
                <DiagramSection />
                <ReviewSection />
              </div>
            </div>
          </main>
          <footer className="bg-relay py-8 text-meta text-relay-ink-2">
            <div className={cx(WRAP, 'flex flex-wrap justify-between gap-3 font-mono')}>
              <span>runs/{route.caseName}/{route.run}/</span>
              <span>Report docs/report.pdf · mục 4.2–4.3</span>
            </div>
          </footer>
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

// Plain mono selects on the relay bar, the reference's `main @ 038867b` line; the label leads, a chevron trails.
const SELECT = 'min-w-0 max-w-[200px] cursor-pointer appearance-none truncate border-0 bg-transparent py-1 pl-1 pr-5 font-mono text-meta text-relay-ink focus:outline-none';

function Picker({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="relative flex min-w-0 items-center rounded-[3px] focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-lamp-yellow">
      <span className="text-relay-ink-2">{label}</span>
      {children}
      <svg aria-hidden viewBox="0 0 12 12" className="pointer-events-none absolute right-0.5 size-3 fill-none stroke-relay-ink-2 stroke-2"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </label>
  );
}
