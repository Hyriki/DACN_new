import type { RoundView } from '../../api/types';
import { OneLine } from '../../layout/OneLine';
import { Cells, FindingList } from '../../ui';

const BACKEND = { EXHAUSTIVE: 'every partition', EXHAUSTIVE_BLOCKS: 'every partition of the must-link blocks', BOUNDED_SEARCH: 'bounded search' } as const;

/** What the solver did on the recorded round: status, how much it looked at, and why nothing fits when INFEASIBLE. */
export function SearchSummary({ round }: { round: RoundView }) {
  const a = round.analysis;
  if (!a) return null;
  const findings = [...(round.problem?.findings ?? []), ...a.findings];
  return (
    <div className="grid gap-2">
      <Cells items={[
        { label: 'SEARCH', value: a.search.status, tone: a.search.status === 'INFEASIBLE' ? 'wait' : undefined },
        { label: 'HOW', value: <OneLine text={BACKEND[a.search.backend] ?? a.search.backend} />, tone: 'muted' },
        { label: 'ENUMERATED', value: a.enumerated ?? '–' },
        { label: 'FEASIBLE', value: a.feasibleCount ?? '–' },
        { label: 'FRONTIER', value: <OneLine text={`${a.frontierSize} non-dominated`} /> },
      ]} />
      {a.search.status === 'INFEASIBLE' && (
        <div role="alert" className="grid gap-1 border-l-2 border-bad pl-2.5 text-meta">
          <b className="text-bad">No partition satisfies the hard rules of this round.</b>
          {a.conflicts.map((c, i) => <span key={i} className="text-ink-2">{c.text}</span>)}
          <span className="text-ink-2">Start a new round below and drop a keep-apart pair or a kept-shared store.</span>
        </div>
      )}
      {a.search.budgetExhausted && <p className="m-0 text-meta text-wait">The search budget ran out: the best partition found is not proven optimal.</p>}
      {findings.length > 0 && (
        <details>
          <summary className="cursor-pointer text-meta text-ink-2">Search findings ({findings.length})</summary>
          <FindingList findings={findings} />
        </details>
      )}
    </div>
  );
}
