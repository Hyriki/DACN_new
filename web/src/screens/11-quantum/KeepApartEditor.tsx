import { useState } from 'react';
import type { KeepApartPair, QuantumComponent } from '../../api/types';
import { Button, cx, INPUT, Sheet } from '../../ui';

interface Props {
  pairs: KeepApartPair[];
  components: QuantumComponent[];
  readOnly: boolean;
  onChange: (pairs: KeepApartPair[]) => void;
}

/** Step 5b: pairs of components that must end up in different quanta, each with a reason. */
export function KeepApartEditor({ pairs, components, readOnly, onChange }: Props) {
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [basis, setBasis] = useState('');
  const name = (id: string) => components.find((c) => c.id === id)?.name ?? id;
  const add = () => {
    onChange([...pairs, { left, right, basis }]);
    setLeft('');
    setRight('');
    setBasis('');
  };
  const select = (label: string, value: string, set: (v: string) => void) => (
    <select aria-label={label} className={cx(INPUT, 'py-1 text-meta')} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">choose…</option>
      {components.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );

  return (
    <Sheet strip={['Step 5 · Keep apart', `${pairs.length} pairs`]}>
      <div className="grid gap-2 px-3.5 py-2.5 text-meta">
        {pairs.length === 0 && <p className="m-0 text-muted">No pair.{readOnly ? '' : ' Add one when two components must never share a quantum.'}</p>}
        {pairs.length > 0 && (
          <ul className="m-0 grid list-none gap-1 p-0">
            {pairs.map((p, i) => (
              <li key={`${p.left}-${p.right}-${i}`} className="flex flex-wrap items-center gap-2">
                <b>{name(p.left)}</b> ≠ <b>{name(p.right)}</b>
                {p.basis && <span className="text-ink-2">· {p.basis}</span>}
                {!readOnly && <Button size="sm" variant="quiet" aria-label={`Remove ${p.left} / ${p.right}`} onClick={() => onChange(pairs.filter((_, j) => j !== i))}>Remove</Button>}
              </li>
            ))}
          </ul>
        )}
        {!readOnly && (
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-center">
            {select('Keep apart: first component', left, setLeft)}
            {select('Keep apart: second component', right, setRight)}
            <input aria-label="Keep apart: reason" className={cx(INPUT, 'py-1 text-meta')} placeholder="Reason" value={basis} maxLength={1000} onChange={(e) => setBasis(e.target.value)} />
            <Button size="sm" variant="outline" disabled={!left || !right || left === right} onClick={add}>Add pair</Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
