import type { RoundView } from '../../api/types';
import { cx, Sheet } from '../../ui';
import { ACCEPTANCE_NOTE, Verdict } from './Acceptability';
import { AXES, ORIGIN, SCORE_NOTE } from './axes';

/** The top candidate partitions of the round (revised Pareto: acceptable frontier first, by score + tax), the leader first. */
export function TopOptions({ round, names }: { round: RoundView; names: Map<string, string> }) {
  const options = round.options;
  if (!options) return null;
  const leader = options.leader?.id;
  const tied = options.tiedWithLeader;
  return (
    <Sheet strip={['Candidates', `${options.top.length} shown${options.acceptance ? ` · ${options.acceptance.acceptable} of ${options.acceptance.candidates} acceptable` : ''}${leader ? ` · leader ${leader}` : ''}`]}>
      <div className="grid gap-2 px-3.5 py-3">
        {tied > 1 && (
          <p role="status" className="m-0 border-l-2 border-wait pl-2 text-meta text-ink-2">
            {tied} candidates tie with the leader on every axis, so the leader is only the tie-break (fewer quanta). Apply characteristics or set
            ASYNC edges in a new round so the solver can tell them apart.
          </p>
        )}
        {options.top.length === 0 && <p className="m-0 text-meta text-muted">No candidate: no partition satisfies the hard rules.</p>}
        {options.top.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-meta">
              <thead>
                <tr className="border-b border-line text-left align-bottom text-tag uppercase text-muted">
                  <th className="py-1 pr-2">#</th><th className="pr-2">Option</th><th className="pr-2">Origin</th><th className="pr-2">Quanta</th>
                  <th className="pr-2">Verdict</th><th className="pr-2 text-right">Score</th>
                  {AXES.map((axis) => <th key={axis.key} title={axis.hint} className="max-w-[90px] pr-2 text-right font-normal normal-case">{axis.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {options.top.map((o) => (
                  <tr key={o.id} className={cx('border-b border-line align-top', o.id === leader && 'bg-accent-soft')}>
                    <td className="py-1 pr-2 font-mono">{o.rank}</td>
                    <td className="pr-2 font-mono">{o.id}{o.id === leader ? ' ★' : ''}{o.pareto ? '' : <span className="block text-tag text-muted">off frontier</span>}</td>
                    <td className="pr-2">{ORIGIN[o.origin]}</td>
                    <td className="pr-2">
                      {o.groups.map((g, i) => (
                        <div key={i}><span className="font-mono text-tag text-muted">Q{i + 1}</span> {g.map((id) => names.get(id) ?? id).join(', ')}</div>
                      ))}
                      {o.rationale && <div className="text-tag text-ink-2">LLM: {o.rationale}</div>}
                    </td>
                    <td className="pr-2"><Verdict a={o.acceptability} /></td>
                    <td className="pr-2 text-right font-mono font-semibold">{o.score}</td>
                    {AXES.map((axis) => <td key={axis.key} className={cx('pr-2 text-right font-mono', !o.vector[axis.key] && 'text-muted')}>{o.vector[axis.key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {options.acceptance?.acceptable === 0 && (
          <p role="status" className="m-0 border-l-2 border-bad pl-2 text-meta text-ink-2">
            No partition is acceptable: every one cuts a SYNC dependency or mixes characteristic sets. Change a SYNC edge to ASYNC or a
            keep-apart rule in a new round.
          </p>
        )}
        <p className="m-0 text-tag text-muted">★ leader (ranking SYNC first). {SCORE_NOTE} {ACCEPTANCE_NOTE}</p>
      </div>
    </Sheet>
  );
}
