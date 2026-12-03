import type { QuantumCount } from '../../api/types';
import { cx, Sheet } from '../../ui';

// Stage 4.5, step 6a as DACN sees it: how many architecture quanta. The LLM proposed several counts on the
// Chapter 4 rules (slide 69: independently deployable, high functional cohesion, synchronous dynamic coupling),
// a guard capped each against the SYNC clusters, code kept three options, and the reviewer chose one in Studio
// after the guard re-verified it. Read-only here. The server reads the receipt item by item: what it could not read
// is listed in `dropped` and shown, so a missing selection or option is never silent.

const AXES: { key: keyof QuantumCount['options'][number]['vector']; label: string }[] = [
  { key: 'sync_cross', label: 'SYNC across' },
  { key: 'data_split', label: 'Data split' },
  { key: 'async_shared', label: 'ASYNC kept' },
  { key: 'characteristic_spread', label: 'Spread' },
  { key: 'characteristic_mix', label: 'Mix' },
];

// `dropped` comes from src/pipeline/quantum-handoff.ts (readQuantumCount); not yet in api/types.ts.
export function QuantumCountSheet({ count }: { count: QuantumCount & { dropped?: string[] } }) {
  const chosen = count.selection;
  const dropped = count.dropped ?? [];
  const strip: [string, string] = ['Quantum count', chosen
    ? `${chosen.state === 'STALE' ? 'stale' : 'chosen'}: ${chosen.option ?? 'edited'} · k=${chosen.k}`
    : dropped.length && !count.options.length ? 'not readable' : `${count.options.length} options · awaiting reviewer`];
  return (
    <Sheet strip={strip}>
      <div className="grid gap-2 px-3.5 py-3 text-meta">
        {dropped.length > 0 && <div role="alert" className="border-l-2 border-wait pl-2 text-wait">
          {dropped.map((line, i) => <span key={`${i}:${line}`} className="block">Not shown: {line}</span>)}
        </div>}
        {count.proposals.length > 0 && <p className="m-0 text-ink-2">
          LLM proposed {count.proposals.map((row) => row.llm_count === row.guarded_count ? `k=${row.llm_count}` : `k=${row.llm_count}→${row.guarded_count}`).join(', ')}
          {' '}(→ = capped by the guard: a quantum cannot cut a SYNC call or an edge of unknown mode).
        </p>}
        {chosen && <p role="status" className={cx('m-0 border-l-2 pl-2', chosen.state === 'STALE' ? 'border-wait' : 'border-accent')}>
          <strong>{chosen.state === 'STALE' ? 'Chosen on an older architecture, re-check: ' + (chosen.recheck_status ?? '') : 'Chosen'}</strong>
          {' '}{chosen.option ?? 'edited'}{chosen.modified ? ' (edited)' : ''} · k={chosen.k} · score {chosen.score} · guard {chosen.guard_status} · {chosen.actor}: {chosen.rationale}
          {(chosen.recheck_findings ?? []).map((line, i) => <span key={`${i}:${line}`} className="block text-ink-2">• {line}</span>)}
        </p>}
        {count.options.length > 0 && <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-line text-left text-tag uppercase text-muted">
                <th className="py-1 pr-2">Option</th><th className="pr-2">k</th><th className="pr-2">Quanta</th><th className="pr-2 text-right">Score</th>
                {AXES.map((axis) => <th key={axis.key} className="pr-2 text-right">{axis.label}</th>)}
                <th className="pr-2">Source</th><th>Trade-off</th>
              </tr>
            </thead>
            <tbody>
              {count.options.map((row, r) => <tr key={`${r}:${row.option}`} className={cx('border-b border-line align-top', chosen?.option === row.option && 'bg-accent-soft')}>
                <td className="py-1 pr-2 font-mono">{row.option}</td>
                <td className="pr-2 font-mono">{row.k}</td>
                <td className="pr-2">
                  {(row.group_names ?? row.groups).map((group, i) => <div key={i}>
                    <span className="font-mono text-tag text-muted">Q{i + 1}</span> {group.join(', ')}
                  </div>)}
                </td>
                <td className="pr-2 text-right font-mono">{row.score}</td>
                {AXES.map((axis) => <td key={axis.key} className="pr-2 text-right font-mono">{row.vector[axis.key]}</td>)}
                <td className="pr-2 text-ink-2">{row.sources.join('; ')}{row.guard_ok === false ? <span className="block font-medium">Not passed by the count guard</span> : null}</td>
                <td className="text-ink-2">{row.tradeoff}{row.llm_rationale ? <span className="block">LLM: {row.llm_rationale}</span> : null}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
        {count.proposals.length > 0 && <details>
          <summary className="cursor-pointer text-tag uppercase text-muted">LLM proposals and Chapter 4 criteria ({count.proposals.length})</summary>
          <ul className="m-0 mt-1 grid gap-1 pl-4">
            {count.proposals.map((row, p) => <li key={`${p}:${row.llm_count}`}>
              <span className="font-mono">k={row.llm_count}</span> {row.rationale} <span className="text-ink-2">Guard: {row.guard_reason}</span>
              {row.checks.map((check, i) => <span key={`${i}:${check}`} className="block text-ink-2">⚠ {check}</span>)}
              {row.criteria.map((item, i) => <span key={`${i}:${item.rule_id}`} className="block">
                <span className="font-mono text-tag">{item.rule_id}</span> {item.assessment}
                {item.evidence_ids.length ? <span className="font-mono text-tag text-muted"> [{item.evidence_ids.join(', ')}]</span> : null}
              </span>)}
            </li>)}
          </ul>
        </details>}
      </div>
    </Sheet>
  );
}
