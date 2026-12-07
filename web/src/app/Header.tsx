import { useRef, type ReactNode } from 'react';
import type { CaseBrief, Job, RunBrief, RunState, User } from '../api/types';
import { fmtRun } from '../pipeline/format';
import { Chevron, cx, LinkButton, Logo, Spinner, StateDot, stateText } from '../ui';
import { HISTORY, isRunId, NEW_RUN, navigate, toHash, type Route } from './routes';
import { useScrollFade } from '../ui/useScrollFade';
import { UserMenu } from './UserMenu';

// The bar at the top of every screen: which case and which run are on screen, the way to the
// history of runs, the job that is running, the way to a new run, and who is signed in. Example
// cases (shared, not the user's own) say so in the case list. Runs are picked on the
// history screen, not in a drop-down: a run needs more than one line to tell it from the others.

interface HeaderProps {
  route: Route;
  cases: CaseBrief[];
  runs: RunBrief[];
  /** State of the run on screen, for the dot beside it. */
  state: RunState | null;
  job: Job | null;
  /** The run viewed last in this case: what the run chip shows on the history screen. */
  lastRun: string | null;
  user: User;
  onSignOut: () => void;
}

// Every control of the bar is one height (h-control) and darkens the same way on hover.
const SELECT = 'h-control min-w-0 max-w-[200px] cursor-pointer appearance-none truncate rounded-[2px] border border-ink bg-sheet py-0 pl-2.5 pr-7 font-mono text-meta font-medium text-ink hover:bg-hover';
const CHIP = 'inline-flex h-control items-center gap-2 rounded-[2px] border px-2.5 font-mono text-meta font-medium no-underline';

// Layout: one 56px row from xl. Below it, the brand and the actions share the first row and the case
// and run controls take a second row of their own, which scrolls sideways on a phone. The product
// name gives way between xl and 1440px, where the single row needs its width; past that the run chip
// shrinks before anything leaves the row.
export function Header({ route, cases, runs, state, job, lastRun, user, onSignOut }: HeaderProps) {
  const { caseName, run } = route;
  const isNew = run === NEW_RUN;
  const isHistory = run === HISTORY;
  const shownRun = isRunId(run) ? run : isHistory ? lastRun : null;
  const brief = runs.find((r) => r.run === shownRun) ?? null;
  const at = (target: string, view = 'overview') => `#${toHash({ caseName, run: target, view })}`;
  const home = caseName && isRunId(run) ? at(run) : '#';
  const controls = useRef<HTMLDivElement>(null);
  const fade = useScrollFade(controls);

  return (
    <header className="flex flex-none flex-wrap items-center gap-x-6 gap-y-2 border-b-[1.5px] border-ink bg-sheet px-4 py-2.5 sm:px-7 xl:h-14 xl:flex-nowrap xl:py-0">
      <a href={home} className="flex flex-none items-center gap-2.5 no-underline">
        <Logo />
        <span className="text-[16px] font-semibold tracking-[-0.01em] xl:max-[1440px]:sr-only">Component Model Studio</span>
      </a>

      <div ref={controls} style={fade}
        className="no-scrollbar order-last -m-1 flex w-[calc(100%+8px)] min-w-0 items-center gap-x-[18px] overflow-x-auto p-1 font-mono text-meta xl:order-none xl:w-auto">
        <label className="relative flex flex-none items-center gap-2">
          <span className="text-muted">CASE</span>
          <select aria-label="Case" value={caseName ?? ''} className={SELECT}
            onChange={(e) => navigate({ caseName: e.target.value, run: isNew ? NEW_RUN : isHistory ? HISTORY : null, view: 'overview' })}>
            {!caseName && <option value="">none selected</option>}
            {cases.map((c) => <option key={c.name} value={c.name}>{c.name}{c.owned === false ? ' · example' : ''}</option>)}
          </select>
          <Chevron className="pointer-events-none absolute right-2.5 size-[10px]" />
        </label>

        {caseName && (
          <nav aria-label="Run" className="flex min-w-0 items-center gap-2">
            <span className="text-muted">RUN</span>
            <RunChip href={shownRun ? at(shownRun) : null} current={!isHistory && !isNew && brief !== null}
              look={isNew ? 'new' : brief ? 'run' : 'none'}>
              {isNew ? 'new run · not started' : brief
                ? <>{state && !isHistory ? <StateDot state={state} /> : <StateDot state={brief.state} />}<span className="min-w-0 truncate" title={runLabel(brief)}>{runLabel(brief)}</span></>
                : <span className="min-w-0 truncate">{shownRun ? fmtRun(shownRun) : 'no run open'}</span>}
            </RunChip>
            <a href={at(HISTORY)} aria-current={isHistory ? 'page' : undefined}
              className={cx(CHIP, 'flex-none', isHistory ? 'border-ink bg-ink text-white' : 'border-ink bg-sheet text-ink hover:bg-hover')}>
              Run history <span className={cx('rounded-[2px] px-1 text-tag', isHistory ? 'bg-white/20' : 'bg-line-2')}>{runs.length}</span>
            </a>
          </nav>
        )}
      </div>

      <div className="ml-auto flex flex-none items-center gap-2.5">
        {job && <span className="inline-flex items-center gap-2 text-meta text-accent"><Spinner /><span className="max-sm:sr-only">{job.caseName} · {job.phase}</span></span>}
        {!isNew && !isHistory && (
          <LinkButton size="sm" href={at(NEW_RUN)} aria-label="New run" className="max-sm:w-control max-sm:px-0">
            <span aria-hidden className="sm:hidden">+</span><span aria-hidden className="max-sm:hidden">+ New run</span>
          </LinkButton>
        )}
        <UserMenu user={user} onSignOut={onSignOut} />
      </div>
    </header>
  );
}

const DECISION: Record<string, string> = { accept: 'accepted', reject: 'rejected' };

/** A run in the header: when it started, its state, the revision drawn and the review decision. */
const runLabel = (r: RunBrief) =>
  [fmtRun(r.run), stateText(r.state), r.revision !== null ? `rev ${r.revision}` : null, r.decision ? DECISION[r.decision] ?? r.decision : null].filter(Boolean).join(' · ');

/**
 * The run on screen (or the one viewed last); a link back to it from the history screen. `none`: no
 * run is open, or the address names one this user has not got: drawn muted and dashed, not as the current run.
 */
function RunChip({ href, current, look, children }: { href: string | null; current: boolean; look: 'run' | 'new' | 'none'; children: ReactNode }) {
  const tone = look === 'none' ? 'border-dashed border-rule bg-sheet text-muted'
    : cx('border-ink', look === 'new' && 'border-dashed', current ? 'bg-accent-soft text-ink' : 'bg-sheet text-ink-2 hover:bg-hover');
  const chip = cx(CHIP, 'min-w-[140px] max-w-[300px] overflow-hidden max-sm:flex-none sm:max-w-[420px]', tone);
  if (!href || current || look === 'none') return <span className={chip} aria-current={current ? 'page' : undefined}>{children}</span>;
  return <a href={href} className={chip} title="Back to this run">{children}</a>;
}
