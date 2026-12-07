import type { RoundView } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, FindingList, Sheet } from '../../ui';
import { ActionNote } from './ActionNote';
import { CountOptions } from './CountOptions';
import { CountRaises } from './CountRaises';
import type { QuantumActions } from './useQuantum';

interface Props { round: RoundView; current: boolean; names: Map<string, string>; q: QuantumActions }

/**
 * How many quanta: one LLM call per round proposes counts citing the Chapter 4 rules, a guard caps each at the
 * SYNC-cluster bound (and again with UNKNOWN edges counted as SYNC), and code builds options A/B/C. Characteristics come
 * first: the panel opens with the characteristic sets to satisfy and every conflict SYNC raises against them.
 */
export function CountPanel({ round, current, names, q }: Props) {
  const count = round.count;
  const noLeader = !round.options?.leader;
  return (
    <Sheet strip={['Quantum count', count ? `${count.options.length} options · ${fmtTime(count.at) ?? ''}` : 'not asked']}>
      <div className="grid gap-2.5 px-3.5 py-3 text-meta">
        {!count && current && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={q.locked || noLeader} onClick={() => void q.count()}>Ask the LLM for quantum counts</Button>
            <span className="text-muted">{noLeader ? 'Not possible: no partition satisfies the hard rules.' : 'Once per round. Gives options A/B/C to start the selection from.'}</span>
          </div>
        )}
        {!count && !current && <p className="m-0 text-muted">The LLM was not asked for a quantum count in this round.</p>}
        <ActionNote q={q} action="count" slow="10–40 s" />
        {count && <CountRaises record={count.record} names={names} />}
        {count && count.record.proposals.length === 0 && <p className="m-0 text-muted">The LLM proposed no usable count; the options come from the search alone.</p>}
        {count && count.record.proposals.length > 0 && (
          <ul className="m-0 grid list-none gap-2 p-0">
            {count.record.proposals.map((p) => (
              <li key={p.llmCount} className="grid gap-0.5 border-l-2 border-line pl-2">
                <span>
                  <b className="font-mono">LLM k={p.llmCount} → checked k={p.guardedCount}</b>
                  {p.llmCount !== p.guardedCount && <span className="text-wait"> (capped)</span>}
                  <span className="text-ink-2"> · {p.guardReason}</span>
                </span>
                <span>{p.rationale}</span>
                {p.criteria.map((c, i) => (
                  <span key={`${c.ruleId}-${i}`} className="text-ink-2">
                    <code className="font-mono text-tag">{c.ruleId}</code> {c.assessment}
                    {c.evidenceIds.length > 0 && <span className="font-mono text-tag text-muted"> [{c.evidenceIds.join(', ')}]</span>}
                  </span>
                ))}
                {p.checks.map((c) => <span key={c} className="text-wait">⚠ {c}</span>)}
                {(p.raised ?? []).map((r) => <span key={r} className="font-bold text-bad">▲ {r}</span>)}
              </li>
            ))}
          </ul>
        )}
        {count && <CountOptions options={count.options} names={names} />}
        {count && count.findings.length > 0 && (
          <details>
            <summary className="cursor-pointer text-ink-2">Dropped or corrected ({count.findings.length})</summary>
            <FindingList findings={count.findings} />
          </details>
        )}
      </div>
    </Sheet>
  );
}
