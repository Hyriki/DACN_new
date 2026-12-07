import type { ProposalStore } from '../../api/types';
import { cx, Sheet } from '../../ui';

interface Props {
  stores: ProposalStore[];
  keepShared: Record<string, boolean>;
  names: Map<string, string>;
  readOnly: boolean;
  onChange: (id: string, keep: boolean) => void;
}

/** Step 5a: data stores and who uses them. Only a keep_shared store of DACN step 2 can be confirmed as a hard rule. */
export function StoresList({ stores, keepShared, names, readOnly, onChange }: Props) {
  const confirmed = stores.filter((s) => keepShared[s.id]).length;
  return (
    <Sheet strip={['Step 5 · Data stores', `${stores.length} stores · ${confirmed} kept shared`]}>
      <p className="m-0 border-b border-line-2 px-3.5 py-2 text-meta text-ink-2">
        A store kept shared forces its components into one quantum. Any other store only costs a data split when its components end up apart.
      </p>
      <ul className="m-0 grid list-none gap-px bg-line-2 p-0">
        {stores.map((s) => {
          const canKeep = s.proposedPolicy === 'KEEP_SHARED';
          const kept = keepShared[s.id] ?? false;
          return (
            <li key={s.id} className={cx('grid gap-1 bg-sheet px-3.5 py-2 text-meta', kept && 'border-l-[3px] border-ink')}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <code className="font-mono text-tag text-muted">{s.id}</code> <b>{s.name}</b>
                  <span className="text-ink-2"> · used by {s.members.map((id) => names.get(id) ?? id).join(', ')}</span>
                </span>
                <span className="font-mono text-tag">suggested in step 2: <b>{s.dacnPolicy}</b></span>
              </div>
              {s.policyReason && <span className="text-tag text-muted">{s.policyReason}</span>}
              {canKeep && (
                <label className="flex items-center gap-2 text-meta">
                  <input type="checkbox" aria-label={`Keep shared (hard rule): ${s.id}`} checked={kept} disabled={readOnly} onChange={(e) => onChange(s.id, e.target.checked)} />
                  Keep shared (hard rule)
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
