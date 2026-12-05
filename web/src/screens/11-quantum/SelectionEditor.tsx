import { useId, useState } from 'react';
import type { OptionLabel, QuantumComponent, RoundView } from '../../api/types';
import { Button, cx, draftFrom, INPUT, QuantaAssign, Segments, Sheet, TAG, toGroups } from '../../ui';
import { ActionNote } from './ActionNote';
import { GuardCheck } from './GuardCheck';
import { guardPasses, initialSelection, sameGroups } from './selection';
import type { QuantumActions } from './useQuantum';

interface Props {
  round: RoundView;
  components: QuantumComponent[];
  /** Who recorded the round, to start the actor field with. */
  actor: string;
  q: QuantumActions;
}

/** Pick option A/B/C (or the leader) as a base, edit it, check it with the guard, then confirm it. */
export function SelectionEditor({ round, components, actor: initialActor, q }: Props) {
  const ids = components.map((c) => c.id);
  const options = round.count?.options ?? [];
  const [start] = useState(() => initialSelection(round.guard, options, round.options?.leader ?? null));
  const [base, setBase] = useState<OptionLabel | null>(start.base);
  const [draft, setDraft] = useState(() => draftFrom(ids, start.groups));
  /** The user picked a base or moved a component: options that arrive later no longer replace the quanta. */
  const [touched, setTouched] = useState(false);
  const countAt = round.count?.at ?? null;
  const [seenCount, setSeenCount] = useState(countAt);
  if (countAt !== seenCount) {
    setSeenCount(countAt);
    if (!touched) {
      const next = initialSelection(round.guard, options, round.options?.leader ?? null);
      setBase(next.base);
      setDraft(draftFrom(ids, next.groups));
    }
  }
  const field = useId();
  const [actor, setActor] = useState(initialActor);
  const [rationale, setRationale] = useState('');
  const groups = toGroups(draft, ids);
  const guard = round.guard && sameGroups(round.guard.groups, groups) ? round.guard : null;
  const canConfirm = guardPasses(guard, groups) && actor.trim() !== '' && rationale.trim() !== '' && !q.locked;

  const edit = (next: typeof draft) => {
    setTouched(true);
    setDraft(next);
  };
  const pick = (label: OptionLabel | 'leader') => {
    const chosen = label === 'leader' ? round.options?.leader?.groups : options.find((o) => o.option === label)?.groups;
    setTouched(true);
    setBase(label === 'leader' ? null : label);
    if (chosen) setDraft(draftFrom(ids, chosen));
  };

  return (
    <Sheet strip={['Selection', guard ? guard.status.replace(/_/g, ' ').toLowerCase() : 'not checked']}>
      <div className="grid gap-2.5 px-3.5 py-3 text-meta">
        <div className="flex flex-wrap items-center gap-2">
          <span className={TAG}>START FROM</span>
          <Segments label="Start from" value={base ?? 'leader'} onPick={pick}
            options={[...options.map((o) => ({ id: o.option as OptionLabel | 'leader', text: `${o.option} · k=${o.k}` })), { id: 'leader', text: 'Leader' }]} />
        </div>
        {options.length === 0 && <p className="m-0 text-muted">Ask the LLM for quantum counts to get options A/B/C, or edit the leader’s partition.</p>}
        <QuantaAssign components={components} draft={draft} onChange={edit} idPrefix={`sel-${round.round}`} />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={q.locked || groups.length === 0} onClick={() => void q.guard(groups, base)}>Check with the guard</Button>
          {round.guard && !guard && <span className="text-wait">The quanta changed since the last check; check again before confirming.</span>}
        </div>
        <ActionNote q={q} action="guard" />
        {guard && <GuardCheck guard={guard} />}
        <div className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
          <label htmlFor={`${field}-actor`} className="grid gap-1">
            <span className={TAG}>ACTOR</span>
            <input id={`${field}-actor`} aria-label="Actor who confirms the selection" className={INPUT} value={actor} maxLength={100} onChange={(e) => setActor(e.target.value)} />
          </label>
          <label htmlFor={`${field}-rationale`} className="grid gap-1">
            <span className={TAG}>RATIONALE</span>
            <textarea id={`${field}-rationale`} aria-label="Rationale for the selection" className={cx(INPUT, 'min-h-[56px]')} value={rationale} maxLength={1000} onChange={(e) => setRationale(e.target.value)} placeholder="Why these quanta" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="accent" disabled={!canConfirm} onClick={() => void q.select(groups, actor.trim(), rationale.trim())}>Confirm</Button>
          {!guardPasses(guard, groups) && <span className="text-muted">Confirm opens after a passing guard check on these quanta.</span>}
        </div>
        <ActionNote q={q} action="select" />
      </div>
    </Sheet>
  );
}
