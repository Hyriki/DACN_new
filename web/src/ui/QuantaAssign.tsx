import { Button } from './Button';
import { cx, INPUT, TAG } from './cx';
import { addQuantum, assign, emptyQuanta, removeQuantum, type GroupDraft } from './groups';

interface Props {
  /** The components in order. */
  components: { id: string; name: string }[];
  draft: GroupDraft;
  onChange: (draft: GroupDraft) => void;
  /** Prefix of the select ids, so two editors on one page do not clash. */
  idPrefix?: string;
}

/** Every component gets a quantum Q1..Qk; quanta can be added and removed, empty ones are named. */
export function QuantaAssign({ components, draft, onChange, idPrefix = 'q' }: Props) {
  const ids = components.map((c) => c.id);
  const numbers = Array.from({ length: draft.k }, (_, i) => i + 1);
  const empty = emptyQuanta(draft, ids);
  const count = (n: number) => ids.filter((id) => (draft.of[id] ?? 1) === n).length;

  return (
    <div className="grid gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={TAG}>QUANTA</span>
        {numbers.map((n) => (
          <span key={n} className={cx('inline-flex items-center gap-1 border px-1.5 font-mono text-tag', count(n) ? 'border-ink' : 'border-dashed border-wait text-wait')}>
            Q{n} · {count(n)}
            {draft.k > 1 && (
              <button type="button" aria-label={`Remove quantum ${n}`} onClick={() => onChange(removeQuantum(draft, n))}
                className="border-0 bg-transparent px-0.5 text-muted hover:text-bad">✕</button>
            )}
          </span>
        ))}
        <Button size="sm" variant="quiet" onClick={() => onChange(addQuantum(draft))}>+ Add quantum</Button>
      </div>
      <ul className="m-0 grid max-h-[340px] list-none gap-1 overflow-auto p-0">
        {components.map((c) => (
          <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2">
            <label htmlFor={`${idPrefix}-${c.id}`} className="min-w-0 truncate text-meta">
              <code className="font-mono text-tag text-muted">{c.id}</code> {c.name}
            </label>
            <select id={`${idPrefix}-${c.id}`} className={cx(INPUT, 'py-1')} value={draft.of[c.id] ?? 1}
              onChange={(e) => onChange(assign(draft, c.id, Number(e.target.value)))}>
              {numbers.map((n) => <option key={n} value={n}>Q{n}</option>)}
            </select>
          </li>
        ))}
      </ul>
      {empty.length > 0 && <p className="m-0 text-meta text-wait">{empty.map((n) => `Q${n}`).join(', ')} {empty.length === 1 ? 'is' : 'are'} empty and will be dropped; the others are renumbered.</p>}
    </div>
  );
}
