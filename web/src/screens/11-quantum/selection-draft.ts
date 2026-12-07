import type { OptionLabel, RoundView } from '../../api/types';
import { draftFrom, type GroupDraft } from '../../ui';
import { canonical, initialSelection } from './selection';

// The unsaved selection of a 4.5 round (step 9): everything the selection editor holds. It is kept while the
// reviewer is on another step (review-drafts.ts) under a key that names what it was built on: the revision, the
// round, the count options and the leader. When any of them changes the key changes and the editor starts
// again, so a draft that began as option A of earlier options is never applied to the new option A.

export interface SelectionDraft {
  /** The option the quanta started from; null for the leader. The guard is told, to name the selection. */
  base: OptionLabel | null;
  quanta: GroupDraft;
  actor: string;
  rationale: string;
}

/** The count options and the leader as the draft sees them: labels and groups, order inside them ignored. */
const basis = (round: RoundView): string => JSON.stringify([
  (round.count?.options ?? []).map((o) => [o.option, canonical(o.groups)]),
  round.options?.leader ? canonical(round.options.leader.groups) : null,
]);

/** Where the draft of this round is kept, and the key of the editor: a new one starts the editor again. */
export const selectionDraftKey = (revision: number | null, round: RoundView): string => `${revision}/${round.round}/${basis(round)}`;

/** A new draft: the editor's starting quanta (selection.ts), the actor who recorded the round, no rationale. */
export function startSelection(round: RoundView, componentIds: string[], actor: string): SelectionDraft {
  const start = initialSelection(round.guard, round.count?.options ?? [], round.options?.leader ?? null);
  return { base: start.base, quanta: draftFrom(componentIds, start.groups), actor, rationale: '' };
}

/** Start again from option A/B/C or the leader; an option that is not there leaves the quanta as they are. */
export function pickBase(draft: SelectionDraft, round: RoundView, componentIds: string[], label: OptionLabel | 'leader'): SelectionDraft {
  const chosen = label === 'leader' ? round.options?.leader?.groups : round.count?.options.find((o) => o.option === label)?.groups;
  return { ...draft, base: label === 'leader' ? null : label, quanta: chosen ? draftFrom(componentIds, chosen) : draft.quanta };
}
