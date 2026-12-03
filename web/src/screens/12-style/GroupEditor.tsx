import { useState } from 'react';
import { Button, cx, INPUT, TAG } from '../../ui';
import { addQuantum, assign, draftFrom, emptyQuanta, removeQuantum, toGroups } from './groups';

interface Props {
  /** The model's components in order. */
  components: { id: string; name: string }[];
  /** Where the editor starts: the last profile's groups, Quantum Studio's, or none. */
  initial: string[][] | null;
  busy: boolean;
  onCompute: (groups: string[][]) => void;
  onCancel: () => void;
}

/** Group by hand: every component gets a quantum number 1..k; empty quanta are dropped when sent. */
export function GroupEditor({ components, initial, busy, onCompute, onCancel }: Props) {
  const ids = components.map((c) => c.id);
  const [draft, setDraft] = useState(() => draftFrom(ids, initial));
  const numbers = Array.from({ length: draft.k }, (_, i) => i + 1);
  const empty = emptyQuanta(draft, ids);
  const count = (n: number) => ids.filter((id) => (draft.of[id] ?? 1) === n).length;

  return (
    <div className="grid gap-2.5 border-t border-line-2 px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={TAG}>QUANTA</span>
        {numbers.map((n) => (
          <span key={n} className={cx('inline-flex items-center gap-1 border px-1.5 font-mono text-tag', count(n) ? 'border-ink' : 'border-dashed border-wait text-wait')}>
            Q{n} · {count(n)}
            {draft.k > 1 && (
              <button type="button" aria-label={`Remove quantum ${n}`} onClick={() => setDraft(removeQuantum(draft, n))}
                className="border-0 bg-transparent px-0.5 text-muted hover:text-bad">✕</button>
            )}
          </span>
        ))}
        <Button size="sm" variant="quiet" onClick={() => setDraft(addQuantum(draft))}>+ Add quantum</Button>
      </div>
      <ul className="m-0 grid max-h-[340px] list-none gap-1 overflow-auto p-0">
        {components.map((c) => (
          <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2">
            <label htmlFor={`q-${c.id}`} className="min-w-0 truncate text-meta">
              <code className="font-mono text-tag text-muted">{c.id}</code> {c.name}
            </label>
            <select id={`q-${c.id}`} className={cx(INPUT, 'py-1')} value={draft.of[c.id] ?? 1}
              onChange={(e) => setDraft(assign(draft, c.id, Number(e.target.value)))}>
              {numbers.map((n) => <option key={n} value={n}>Q{n}</option>)}
            </select>
          </li>
        ))}
      </ul>
      {empty.length > 0 && <p className="m-0 text-meta text-wait">{empty.map((n) => `Q${n}`).join(', ')} {empty.length === 1 ? 'is' : 'are'} empty and will be dropped; the others are renumbered.</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="accent" disabled={busy || ids.length === 0} onClick={() => onCompute(toGroups(draft, ids))}>Compute with these quanta</Button>
        <Button size="sm" variant="quiet" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
