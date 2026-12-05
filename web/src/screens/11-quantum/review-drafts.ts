import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import type { ReviewDraft } from './review-form';

// The unsaved review of a 4.5 round, kept while the form is not on screen (the user looks at the candidates or
// another stage and comes back) until the round is recorded or another round (or revision) opens. One draft per
// run, for one revision and round; only a draft the user changed is kept.

const kept = new Map<string, { round: string; draft: ReviewDraft }>();

/** The draft of `round` (revision/round) in `run` (case/run): the kept one, else `start()`. `forget` drops it once recorded. */
export function useReviewDraft(run: string, round: string, start: () => ReviewDraft): [ReviewDraft, Dispatch<SetStateAction<ReviewDraft>>, () => void] {
  const [draft, setState] = useState<ReviewDraft>(() => {
    const own = kept.get(run);
    return own?.round === round ? own.draft : start();
  });
  const setDraft = useCallback<Dispatch<SetStateAction<ReviewDraft>>>((next) => setState((prev) => {
    const value = typeof next === 'function' ? next(prev) : next;
    kept.set(run, { round, draft: value });
    return value;
  }), [run, round]);
  const forget = useCallback(() => { kept.delete(run); }, [run]);
  return [draft, setDraft, forget];
}
