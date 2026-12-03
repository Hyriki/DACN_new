import type { QuantumComponent } from '../../api/types';
import { Sheet } from '../../ui';

/** External systems (not deployed by this system, so in no quantum) and what the proposal left out. */
export function OutsideNotes({ externalSystems, notes }: { externalSystems: QuantumComponent[]; notes: string[] }) {
  if (!externalSystems.length && !notes.length) return null;
  return (
    <Sheet strip={['Outside the problem', `${externalSystems.length} external · ${notes.length} notes`]}>
      <div className="grid gap-2 px-3.5 py-2.5 text-meta">
        {externalSystems.length > 0 && (
          <p className="m-0">
            <b>Not in any quantum:</b> {externalSystems.map((c) => `${c.name} (${c.id})`).join(', ')}. An edge to an external system costs nothing.
          </p>
        )}
        {notes.length > 0 && <ul className="m-0 grid list-disc gap-0.5 pl-4 text-ink-2">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </div>
    </Sheet>
  );
}
