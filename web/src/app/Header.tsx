import type { ReactNode } from 'react';
import type { CaseBrief, Job, RunBrief, RunState, User } from '../api/types';
import { fmtRun } from '../pipeline/format';
import { Chevron, cx, LinkButton, Logo, Spinner, StateDot, stateText } from '../ui';
import { HISTORY, isRunId, NEW_RUN, navigate, toHash, type Route } from './routes';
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

const SELECT = 'h-[30px] min-w-0 max-w-[200px] cursor-pointer appearance-none truncate rounded-[2px] border border-ink bg-sheet py-0 pl-2.5 pr-7 font-mono text-meta font-medium text-ink';
const CHIP = 'inline-flex h-[30px] min-w-0 items-center gap-2 rounded-[2px] border px-2.5 font-mono text-meta font-medium no-underline';

export function Header({ route, cases, runs, state, job, lastRun, user, onSignOut }: HeaderProps) {
  const { caseName, run } = route;
  const isNew = run === NEW_RUN;
  const isHistory = run === HISTORY;
  const shownRun = isRunId(run) ? run : isHistory ? lastRun : null;
  const brief = runs.find((r) => r.run === shownRun) ?? null;
  const at = (target: string, view = 'overview') => `#${toHash({ caseName, run: target, view })}`;
  const home = caseName && isRunId(run) ? at(run) : '#';

  return (
    <header className="flex min-h-14 flex-none flex-wrap items-center gap-x-6 gap-y-2 border-b-[1.5px] border-ink bg-sheet px-4 py-2 sm:px-7">
      <a href={home} className="flex items-center gap-2.5 no-underline">
        <Logo />
        <span className="text-[16px] font-semibold tracking-[-0.01em]">Component Model Studio</span>
      </a>

      <div className="flex min-w-0 flex-wrap items-center gap-x-[18px] gap-y-1.5 font-mono text-meta">
        <label className="relative flex min-w-0 items-center gap-2">
          <span className="text-muted">CASE</span>
          <select aria-label="Case" value={caseName ?? ''} className={SELECT}
            onChange={(e) => navigate({ caseName: e.target.value, run: isNew ? NEW_RUN : isHistory ? HISTORY : null, view: 'overview' })}>
            {!caseName && <option value="">none selected</option>}
            {cases.map((c) => <option key={c.name} value={c.name}>{c.name}{c.owned === false ? ' · example' : ''}</option>)}
          </select>
          <Chevron className="pointer-events-none absolute right-2.5 size-[10px]" />
        </label>

        {caseName && (
          <nav aria-label="Run" className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-muted">RUN</span>
            <RunChip href={shownRun ? at(shownRun) : null} current={!isHistory && !isNew}
              dashed={isNew}>
              {isNew ? 'new run · not started' : brief
                ? <>{state && !isHistory ? <StateDot state={state} /> : <StateDot state={brief.state} />}<span className="min-w-0 truncate" title={runLabel(brief)}>{runLabel(brief)}</span></>
                : shownRun ? fmtRun(shownRun) : 'no run open'}
            </RunChip>
            <a href={at(HISTORY)} aria-current={isHistory ? 'page' : undefined}
              className={cx(CHIP, isHistory ? 'border-ink bg-ink text-white' : 'border-ink bg-sheet text-ink hover:bg-wash')}>
              Run history <span className={cx('rounded-[2px] px-1 text-tag', isHistory ? 'bg-white/20' : 'bg-wash')}>{runs.length}</span>
            </a>
          </nav>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        {job && <span className="inline-flex items-center gap-2 text-meta text-accent"><Spinner />{job.caseName} · {job.phase}</span>}
        {!isNew && (
          <LinkButton size="sm" href={at(NEW_RUN)} className="!h-[34px] !px-3.5 !text-body">
            + New run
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

/** The run on screen (or the one viewed last); a link back to it from the history screen. */
function RunChip({ href, current, dashed, children }: { href: string | null; current: boolean; dashed: boolean; children: ReactNode }) {
  const look = cx(CHIP, 'max-w-[420px] overflow-hidden border-ink', dashed && 'border-dashed', current ? 'bg-accent-soft text-ink' : 'bg-sheet text-ink-2 hover:bg-wash');
  if (!href || current) return <span className={look} aria-current={current ? 'page' : undefined}>{children}</span>;
  return <a href={href} className={look} title="Back to this run">{children}</a>;
}
