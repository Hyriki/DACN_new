import { useId, useMemo } from 'react';
import type { QuantumProposal } from '../../api/types';
import { useRun } from '../../run/context';
import { Button, cx, INPUT, Sheet, TAG } from '../../ui';
import { ActionNote } from './ActionNote';
import { changedEdges, changedLabels, draftFrom, reviewIssues, toRoundRequest } from './review-form';
import { useReviewDraft } from './review-drafts';
import { ReviewSections } from './ReviewSections';
import type { QuantumActions } from './useQuantum';

interface Props {
  /** The revision the round belongs to, with the round: where an unsaved draft is kept (review-drafts.ts). */
  revision: number | null;
  round: number;
  proposal: QuantumProposal;
  names: Map<string, string>;
  /** Who recorded the last round, to start the actor field with. */
  actor: string;
  q: QuantumActions;
  onRecorded: () => void;
}

/** The current round's review, editable: steps 2–5 on the prefill, then who records it and why. */
export function ReviewForm({ revision, round, proposal, names, actor, q, onRecorded }: Props) {
  const { caseName, run } = useRun();
  const field = useId();
  const [draft, setDraft, forget] = useReviewDraft(`${caseName}/${run}`, `${revision}/${round}`, () => draftFrom(proposal, round === 1, actor));
  const changed = useMemo(() => ({ edges: changedEdges(draft, proposal), labels: changedLabels(draft, proposal) }), [draft, proposal]);
  const issues = reviewIssues(draft, proposal);
  const record = async () => {
    if (!(await q.record(toRoundRequest(draft, proposal)))) return;
    forget();
    onRecorded();
  };

  return (
    <>
      <ReviewSections proposal={proposal} draft={draft} changed={changed} names={names} readOnly={false} setDraft={setDraft} />
      <Sheet strip={[`Record round ${round}`, `${changed.edges.size} modes · ${changed.labels.size} labels changed`]}>
        <div className="grid gap-2.5 px-3.5 py-3">
          <div className="grid gap-2.5 sm:grid-cols-[220px_minmax(0,1fr)]">
            <label htmlFor={`${field}-actor`} className="grid gap-1">
              <span className={TAG}>ACTOR</span>
              <input id={`${field}-actor`} aria-label={`Actor who records round ${round}`} className={INPUT} value={draft.actor} maxLength={100} onChange={(e) => setDraft((d) => ({ ...d, actor: e.target.value }))} placeholder="Your name or role" />
            </label>
            <label htmlFor={`${field}-rationale`} className="grid gap-1">
              <span className={TAG}>RATIONALE</span>
              <textarea id={`${field}-rationale`} aria-label={`Rationale for round ${round}`} className={cx(INPUT, 'min-h-[64px]')} value={draft.rationale} maxLength={1500}
                onChange={(e) => setDraft((d) => ({ ...d, rationale: e.target.value }))} placeholder="Why these modes, labels and rules" />
            </label>
          </div>
          {issues.length > 0 && <ul className="m-0 grid list-disc gap-0.5 pl-4 text-meta text-wait">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" disabled={issues.length > 0 || q.locked} onClick={() => void record()}>Record round {round}</Button>
            <span className="text-meta text-muted">The solver runs at once on the recorded round; a recorded round is never changed, a change is a new round.</span>
          </div>
          <ActionNote q={q} action="record" />
        </div>
      </Sheet>
    </>
  );
}
