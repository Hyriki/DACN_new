import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import type { ReviewDraft } from './review-form';
import type { SelectionDraft } from './selection-draft';

// Unsaved work of a 4.5 round, kept while its form is not on screen (the user looks at another step or another
// stage and comes back): the review of the round (steps 1–5) until it is recorded, and the selection (step 9)
// until it is confirmed. One draft of each kind per run, under a key that names what it was made for (revision
// and round; for the selection also its options, selection-draft.ts). Only a draft the user changed is kept,
// and it is handed back only under the same key.

export type Kept<T> = Map<string, { key: string; draft: T }>;

export const keep = <T>(kept: Kept<T>, run: string, key: string, draft: T): void => { kept.set(run, { key, draft }); };

/** The draft kept for `run` (case/run) if it was made under `key`, else null. */
export function keptDraft<T>(kept: Kept<T>, run: string, key: string): T | null {
  const own = kept.get(run);
  return own?.key === key ? own.draft : null;
}

type DraftState<T> = [T, Dispatch<SetStateAction<T>>, () => void];

/** The kept draft, else `start()`; read once, so the form takes `key` as its React key too. `forget` drops it. */
function useKeptDraft<T>(kept: Kept<T>, run: string, key: string, start: () => T): DraftState<T> {
  const [draft, setState] = useState<T>(() => keptDraft(kept, run, key) ?? start());
  const setDraft = useCallback<Dispatch<SetStateAction<T>>>((next) => setState((prev) => {
    const value = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
    keep(kept, run, key, value);
    return value;
  }), [kept, run, key]);
  const forget = useCallback(() => { kept.delete(run); }, [kept, run]);
  return [draft, setDraft, forget];
}

const reviews: Kept<ReviewDraft> = new Map();
const selections: Kept<SelectionDraft> = new Map();

/** The review draft of `round` (revision/round) in `run`; `forget` once the round is recorded. */
export const useReviewDraft = (run: string, round: string, start: () => ReviewDraft): DraftState<ReviewDraft> => useKeptDraft(reviews, run, round, start);

/** The selection draft under `key` (selectionDraftKey) in `run`; `forget` once the selection is confirmed. */
export const useSelectionDraft = (run: string, key: string, start: () => SelectionDraft): DraftState<SelectionDraft> => useKeptDraft(selections, run, key, start);
