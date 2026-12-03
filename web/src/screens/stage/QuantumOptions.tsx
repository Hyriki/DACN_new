import type { QuantumOption } from '../../api/types';
import { cx, Sheet } from '../../ui';

// Stage 4.5, step 6 as DACN sees it: the candidate quanta Quantum Studio returned in its receipt
// (solver frontier first, then LLM-only groupings), each with the cost vector that ranked it.
// Read-only: choosing and feedback happen in Studio.

const ORIGIN = { SOLVER: 'Solver', LLM: 'LLM', BOTH: 'Solver + LLM' } as const;
const AXES: { key: keyof QuantumOption['vector']; label: string }[] = [
  { key: 'sync_cross', label: 'SYNC across' },
  { key: 'data_split', label: 'Data split' },
  { key: 'async_shared', label: 'ASYNC kept' },
  { key: 'characteristic_spread', label: 'Spread' },
  { key: 'characteristic_mix', label: 'Mix' },
];

export function QuantumOptions({ options, tied, round }: { options: QuantumOption[]; tied: number | undefined; round: number }) {
  const strip: [string, string] = ['Quantum options', `round ${round} · ${options.length} shown`];
  return (
    <Sheet strip={strip}>
      <div className="grid gap-2 px-3.5 py-3">
        {tied !== undefined && tied > 1 && <p role="status" className="m-0 border-l-2 border-wait pl-2 text-meta text-ink-2">
          {tied} options tie with the lead on every cost axis, so the lead is only the tie-break (fewer quanta). Apply quality
          characteristics or set ASYNC edges in Studio (steps 3–4) so the optimizer can tell them apart.
        </p>}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr className="border-b border-line text-left text-tag uppercase text-muted">
                <th className="py-1 pr-2">#</th><th className="pr-2">Option</th><th className="pr-2">Source</th><th className="pr-2">Quanta</th>
                <th className="pr-2 text-right">Score</th>
                {AXES.map((axis) => <th key={axis.key} className="pr-2 text-right">{axis.label}</th>)}
                <th>Why (LLM)</th>
              </tr>
            </thead>
            <tbody>
              {options.map((option) => <tr key={option.id} className={cx('border-b border-line align-top', option.rank === 1 && 'bg-accent-soft')}>
                <td className="py-1 pr-2 font-mono">{option.rank}</td>
                <td className="pr-2 font-mono">{option.id}{option.pareto ? '' : ' (dominated)'}</td>
                <td className="pr-2">{ORIGIN[option.origin]}</td>
                <td className="pr-2">
                  {(option.group_names ?? option.groups).map((group, i) => <div key={i}>
                    <span className="font-mono text-tag text-muted">Q{i + 1}</span> {group.join(', ')}
                  </div>)}
                </td>
                <td className="pr-2 text-right font-mono">{option.score}</td>
                {AXES.map((axis) => <td key={axis.key} className="pr-2 text-right font-mono">{option.vector[axis.key]}</td>)}
                <td className="text-ink-2">{option.rationale ?? '–'}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="m-0 text-tag text-muted">Score = 3×SYNC across + 6×data split + 1×ASYNC kept + 2×spread + 2×mix (design cost, lower is better), not a runtime measurement.</p>
      </div>
    </Sheet>
  );
}
