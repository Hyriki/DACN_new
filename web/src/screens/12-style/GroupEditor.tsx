import { useState } from 'react';
import { Button, draftFrom, QuantaAssign, toGroups } from '../../ui';

interface Props {
  /** The model's components in order. */
  components: { id: string; name: string }[];
  /** Where the editor starts: the last profile's groups, the 4.5 selection's, or none. */
  initial: string[][] | null;
  busy: boolean;
  onCompute: (groups: string[][]) => void;
  onCancel: () => void;
}

/** Group by hand: every component gets a quantum number 1..k; empty quanta are dropped when sent. */
export function GroupEditor({ components, initial, busy, onCompute, onCancel }: Props) {
  const ids = components.map((c) => c.id);
  const [draft, setDraft] = useState(() => draftFrom(ids, initial));

  return (
    <div className="grid gap-2.5 border-t border-line-2 px-3.5 py-3">
      <QuantaAssign components={components} draft={draft} onChange={setDraft} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="accent" disabled={busy || ids.length === 0} onClick={() => onCompute(toGroups(draft, ids))}>Compute with these quanta</Button>
        <Button size="sm" variant="quiet" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
