import type { RunHistory } from '../../api/types';
import { fmtMs, fmtNum, label, plural } from '../../pipeline/format';
import { HEAD, ROW } from '../../records/table';
import { cx, StateDot, stateText, TAG } from '../../ui';
import { shortModel, started, took } from './history';

// One line per run: when it started, its state, what it produced, what is still open for the Solution Architect,
// the review decision and what the LLM cost. A line is a link that opens the run.

const COLS = 'grid-cols-[minmax(150px,1.3fr)_minmax(130px,1fr)_minmax(150px,1.2fr)_minmax(110px,0.9fr)_minmax(80px,0.6fr)_minmax(120px,0.9fr)_minmax(140px,1fr)]';
const SUB = 'mt-0.5 block truncate font-mono text-tag text-muted';
/** How a run went through the phases (src/cli/run-case.ts `--phase`). */
const PHASE: Record<string, string> = { clarify: 'questions only', build: 'answers, then build', all: 'all steps' };

interface RunTableProps {
  caseName: string;
  runs: RunHistory[];
  /** The run viewed last, marked in the list; null when none was. */
  current: string | null;
  /** The address that opens a run. */
  href: (run: string) => string;
}

export function RunTable({ caseName, runs, current, href }: RunTableProps) {
  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label={`Runs of ${caseName}`} className="min-w-[1000px]">
        <div role="row" className={cx(HEAD, COLS)}>
          {['STARTED', 'STATE', 'RESULT', 'OPEN QUESTIONS', 'REVIEW', 'LLM', 'COST'].map((h) => <span key={h} role="columnheader">{h}</span>)}
        </div>
        {runs.map((r) => <Line key={r.run} run={r} href={href(r.run)} current={r.run === current} />)}
      </div>
    </div>
  );
}

function Line({ run: r, href, current }: { run: RunHistory; href: string; current: boolean }) {
  const duration = took(r);
  return (
    // A row is not a link (axe aria-allowed-role): the start time is, and it stretches over the whole row.
    <div role="row" className={cx(ROW, COLS, 'relative border-l-[3px] hover:bg-wash', current ? 'border-l-accent bg-accent-soft' : 'border-l-transparent')}>
      <span role="cell" className="min-w-0">
        <a href={href} aria-current={current ? 'true' : undefined} className="font-semibold text-ink no-underline after:absolute after:inset-0">{started(r)}</a>
        {current && <span className="ml-2 font-mono text-tag text-accent">viewing</span>}
        <span className={SUB} title={r.run}>{r.run}</span>
      </span>
      <span role="cell" className="min-w-0">
        <span className="inline-flex items-center gap-1.5"><StateDot state={r.state} />{stateText(r.state)}</span>
        <span className={SUB}>{PHASE[r.phase] ?? r.phase}{duration ? ` · ${duration}` : ''}</span>
      </span>
      <span role="cell" className="min-w-0">
        {r.result ? (
          <>
            <span>{plural(r.result.components, 'component')} · {plural(r.result.relationships, 'dependency', 'dependencies')}</span>
            <span className={SUB}>{r.revision !== null ? `rev ${r.revision}` : 'rev –'}{r.stopped ? ` · stopped: ${label(r.stopped)}` : ''}</span>
          </>
        ) : <span className="text-muted">no model yet</span>}
      </span>
      <span role="cell" className="min-w-0">
        {r.result ? (
          <>
            <span>{r.result.openQuestions} open</span>
            {r.result.assumed > 0 && <span className={cx(SUB, '!text-wait')}>{r.result.assumed} assumed</span>}
          </>
        ) : <span className="text-muted">–</span>}
      </span>
      <span role="cell" className={cx(r.decision === 'reject' ? 'text-bad' : r.decision === 'accept' ? 'font-semibold' : 'text-muted')}>
        {r.decision === 'accept' ? 'accepted' : r.decision === 'reject' ? 'rejected' : 'not reviewed'}
      </span>
      <span role="cell" className="min-w-0">
        <span className="font-mono text-meta">{shortModel(r.llmModel) ?? '–'}</span>
        {r.useCache !== null && <span className={SUB}>{r.useCache ? 'LLM replies reused' : 'new LLM calls'}</span>}
      </span>
      <span role="cell" className="min-w-0 font-mono text-meta">
        {r.cost.calls > 0 ? (
          <>
            <span>{plural(r.cost.calls, 'call')} · {fmtNum(r.cost.tokens)} tok</span>
            <span className={SUB}>{fmtMs(r.cost.ms)} LLM</span>
          </>
        ) : <span className={TAG}>no LLM calls</span>}
      </span>
    </div>
  );
}
