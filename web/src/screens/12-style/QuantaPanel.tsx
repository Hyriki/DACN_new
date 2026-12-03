import { useState } from 'react';
import type { StyleStatus } from '../../api/types';
import { plural } from '../../pipeline/format';
import { useRun } from '../../run/context';
import { Button, Sheet, Spinner } from '../../ui';
import { GroupEditor } from './GroupEditor';
import type { useStyle } from './useStyle';

interface Props {
  status: StyleStatus;
  names: Map<string, string>;
  style: ReturnType<typeof useStyle>;
}

/** Where the quanta come from: Quantum Studio's confirmed choice or groups by hand, and what was left out. */
export function QuantaPanel({ status, names, style }: Props) {
  const { detail } = useRun();
  const [editing, setEditing] = useState(false);
  /** A compute that would clear saved answers waits here for a second click. */
  const [pending, setPending] = useState<{ groups?: string[][] } | null>(null);
  const profile = status.profile;
  // Quantum Studio's choice counts only for a package of the current revision (as the server checks).
  const sent = !!detail.model && detail.quantum?.handoff?.revision === detail.model.revision;
  const studio = sent ? detail.quantum?.receipt?.optimizer?.quantum_count?.selection : undefined;
  const error = style.error?.action === 'compute' ? style.error : null;
  const busy = style.busy === 'compute' || style.running;
  const components = (detail.model?.components ?? []).map((c) => ({ id: c.id, name: c.name }));

  const run = async (groups?: string[][]) => {
    setPending(null);
    if (await style.compute(groups)) setEditing(false);
  };
  const ask = (groups?: string[][]) => (status.answers.length > 0 ? setPending({ groups }) : void run(groups));

  return (
    <Sheet strip={['Quanta', profile ? plural(profile.groups.length, 'quantum', 'quanta') : 'not computed']}>
      {profile && (
        <ol className="m-0 grid list-none gap-1.5 px-3.5 pt-3">
          {profile.groups.map((group, i) => (
            <li key={i} className="grid grid-cols-[34px_minmax(0,1fr)] gap-1.5 text-meta">
              <b className="font-mono">Q{i + 1}</b>
              <span>{group.map((id) => names.get(id) ?? id).join(', ') || <i className="text-muted">empty</i>}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="grid gap-2.5 px-3.5 py-3">
        {profile && profile.notes.length > 0 && (
          <details>
            <summary className="cursor-pointer text-meta font-semibold text-wait">Left out ({profile.notes.length})</summary>
            <ul className="m-0 mt-1 grid list-disc gap-0.5 pl-4 text-meta text-ink-2">{profile.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </details>
        )}
        <p className="m-0 text-meta text-ink-2">
          {studio?.state === 'CONFIRMED' ? `Quantum Studio confirmed ${plural(studio.groups.length, 'quantum', 'quanta')} for this run.`
            : 'Quantum Studio has no confirmed quantum choice for this run; you can group the components by hand.'}
        </p>
        {error && (
          <div role="alert" className="grid gap-1.5 border-l-2 border-bad pl-2 text-meta text-bad">
            <span>{error.status === 409 ? 'Refused: ' : ''}{error.message}</span>
            {error.status === 409 && !editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Group by hand instead</Button>}
          </div>
        )}
        {pending ? (
          <div className="grid gap-2 border-[1.5px] border-wait bg-wait-soft p-2.5 text-meta">
            <span>Computing again starts the review over: the {plural(status.answers.length, 'saved answer')} on the cards will be cleared. Decisions already recorded are kept.</span>
            <div className="flex gap-2">
              <Button size="sm" variant="accent" disabled={busy} onClick={() => void run(pending.groups)}>Compute anyway</Button>
              <Button size="sm" variant="quiet" onClick={() => setPending(null)}>Keep my answers</Button>
            </div>
          </div>
        ) : !editing && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={profile ? 'outline' : 'accent'} disabled={busy} onClick={() => ask()}>
              {busy ? <><Spinner /> Computing…</> : "Use Quantum Studio's choice"}
            </Button>
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => setEditing(true)}>Group by hand</Button>
          </div>
        )}
        {profile && !pending && !editing && status.answers.length > 0 && <p className="m-0 text-tag text-muted">Computing again clears the saved answers.</p>}
      </div>
      {editing && (
        <GroupEditor components={components} initial={profile?.groups ?? studio?.groups ?? null} busy={busy}
          onCompute={(groups) => ask(groups)} onCancel={() => setEditing(false)} />
      )}
    </Sheet>
  );
}
