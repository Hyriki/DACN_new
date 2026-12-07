import type { CountRecord } from '../../api/types';

const yesNo = (v: boolean | null) => (v === null ? 'not said' : v ? 'yes' : 'no');

/**
 * Characteristics first (QUANTUM-COUNT-CH4@3): how many quanta the characteristic sets need, how many SYNC lets be
 * kept apart, every conflict where SYNC joins different sets (raised, never settled silently), and the LLM's own
 * reading next to the code's. Counts recorded before @3 have none of this and show nothing.
 */
export function CountRaises({ record, names }: { record: CountRecord; names: Map<string, string> }) {
  const facts = record.characteristics;
  if (!facts) return null;
  const blocked = facts.conflicts.length > 0;
  const a = record.analysis;
  const name = (id: string) => names.get(id) ?? id;
  return (
    <div className="grid gap-1 border-l-2 border-ink pl-2">
      <span>
        <b>Characteristics first:</b> {facts.quantaNeeded} characteristic set{facts.quantaNeeded === 1 ? '' : 's'} to satisfy
        {' '}(S69-SCOPE, S69-DIFFERING); SYNC lets {facts.quantaReachable} of them be kept apart
        {blocked ? <b className="text-bad"> · SYNC blocks the split</b> : <span className="text-ink-2"> · no conflict with SYNC</span>}
      </span>
      {facts.conflicts.map((c) => (
        <span key={c.components.join()} className="text-ink-2">
          {c.sets.map((x) => `${x.components.map(name).join(', ')} (${x.characteristics.join(', ') || 'no characteristic'})`).join(' · ')}
          <span className="font-mono text-tag"> joined by {c.links.join(', ') || 'keep-together rules'}</span>
        </span>
      ))}
      {a && (
        <span className="text-ink-2">
          LLM: {a.characteristicSetsNeeded ?? '?'} sets, SYNC blocks the split: {yesNo(a.syncBlocksSplit)}. {a.explanation}
          {a.evidenceIds.length > 0 && <span className="font-mono text-tag text-muted"> [{a.evidenceIds.join(', ')}]</span>}
        </span>
      )}
      {(record.raised ?? []).map((r) => <span key={r} className="font-bold text-bad">▲ {r}</span>)}
    </div>
  );
}
