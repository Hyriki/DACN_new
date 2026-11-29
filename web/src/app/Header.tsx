import type { ReactNode } from 'react';
import type { CaseBrief, Job, RunBrief, RunState } from '../api/types';
import { fmtRun } from '../pipeline/format';
import { Chevron, cx, LinkButton, Logo, Spinner, StateDot, stateText } from '../ui';
import { NEW_RUN, navigate, toHash, type Route } from './routes';

// The bar at the top of every screen: which case and which run are on screen, the job that is
// running, and the way to a new run.

interface HeaderProps {
  route: Route;
  cases: CaseBrief[];
  runs: RunBrief[];
  /** State of the run on screen, for the dot beside the run picker. */
  state: RunState | null;
  job: Job | null;
}

const SELECT = 'h-[30px] min-w-0 max-w-[200px] cursor-pointer appearance-none truncate rounded-[2px] border border-ink bg-sheet py-0 pl-2.5 pr-7 font-mono text-meta font-medium text-ink';

export function Header({ route, cases, runs, state, job }: HeaderProps) {
  const isNew = route.run === NEW_RUN;
  const home = route.caseName && route.run ? `#${toHash({ caseName: route.caseName, run: route.run, view: 'overview' })}` : '#';
  return (
    <header className="flex min-h-14 flex-none flex-wrap items-center gap-x-6 gap-y-2 border-b-[1.5px] border-ink bg-sheet px-4 py-2 sm:px-7">
      <a href={home} className="flex items-center gap-2.5 no-underline">
        <Logo />
        <span className="text-[16px] font-semibold tracking-[-0.01em]">Component Model Studio</span>
      </a>

      <div className="flex min-w-0 flex-wrap items-center gap-x-[18px] gap-y-1.5 font-mono text-meta">
        <Picker label="CASE">
          <select aria-label="Case" value={route.caseName ?? ''} className={SELECT}
            onChange={(e) => navigate({ caseName: e.target.value, run: isNew ? NEW_RUN : null, view: 'overview' })}>
            {!route.caseName && <option value="">chưa chọn</option>}
            {cases.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </Picker>
        <Picker label="RUN" dot={state && !isNew ? <StateDot state={state} /> : null}>
          <select aria-label="Run" value={route.run ?? ''} className={cx(SELECT, 'max-w-[320px]', isNew && 'border-dashed')}
            onChange={(e) => navigate({ caseName: route.caseName, run: e.target.value, view: 'overview' })}>
            <option value={NEW_RUN}>run mới · chưa chạy</option>
            {runs.map((r) => <option key={r.run} value={r.run}>{runLabel(r)}</option>)}
          </select>
        </Picker>
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        {job && <span className="inline-flex items-center gap-2 text-meta text-accent"><Spinner />{job.caseName} · {job.phase}</span>}
        {!isNew && (
          <LinkButton size="sm" href={`#${toHash({ caseName: route.caseName, run: NEW_RUN, view: 'overview' })}`} className="!h-[34px] !px-3.5 !text-body">
            + Run mới
          </LinkButton>
        )}
      </div>
    </header>
  );
}

/** A run in the picker: when it started, its state, the revision drawn and the review decision. */
const runLabel = (r: RunBrief) =>
  [fmtRun(r.run), stateText(r.state), r.revision !== null ? `rev ${r.revision}` : null, r.decision].filter(Boolean).join(' · ');

function Picker({ label, dot, children }: { label: string; dot?: ReactNode; children: ReactNode }) {
  return (
    <label className="relative flex min-w-0 items-center gap-2">
      <span className="text-muted">{label}</span>
      {dot}
      {children}
      <Chevron className="pointer-events-none absolute right-2.5 size-[10px]" />
    </label>
  );
}
