import { useMemo } from 'react';
import type { QuantumStatus, RoundView } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Empty, Sheet } from '../../ui';
import { CharacteristicRanking } from './CharacteristicRanking';
import { draftFrom } from './review-form';
import { ReviewForm } from './ReviewForm';
import { ReviewSections } from './ReviewSections';
import type { QuantumActions } from './useQuantum';

interface Props {
  status: QuantumStatus;
  round: RoundView;
  names: Map<string, string>;
  q: QuantumActions;
  onRecorded: () => void;
}

/** Steps 2–5 of a round: the form while the current round is open, what was recorded afterwards. */
export function ReviewView({ status, round, names, q, onRecorded }: Props) {
  const recorded = round.review;
  const lastActor = [...status.rounds].reverse().find((r) => r.review)?.review?.review.actor ?? '';
  const ranking = <CharacteristicRanking ranking={status.characteristicRanking ?? []} names={names} />;
  if (recorded) return <>{ranking}<RecordedReview round={round} names={names} /></>;
  if (round.round !== status.currentRound) return <Empty>Round {round.round} was never recorded.</Empty>;
  if (!status.proposal) return <Empty>{status.reason ?? 'This round has no prefill.'}</Empty>;
  return <>{ranking}<ReviewForm key={`${status.revision}-${round.round}`} revision={status.revision} round={round.round} proposal={status.proposal} names={names} actor={lastActor} q={q} onRecorded={onRecorded} /></>;
}

/** A recorded round, read-only: the reviewed state, marked where the reviewer changed the prefill. */
function RecordedReview({ round, names }: { round: RoundView; names: Map<string, string> }) {
  const recorded = round.review!;
  const draft = useMemo(() => ({ ...draftFrom(recorded.state, false, recorded.review.actor), rationale: recorded.review.rationale }), [recorded]);
  const changed = useMemo(() => ({
    edges: new Set(Object.keys(recorded.review.modes ?? {})),
    labels: new Set((recorded.review.labels ?? []).map((l) => l.characteristicId)),
  }), [recorded]);
  return (
    <>
      <Sheet strip={[`Round ${round.round} recorded`, fmtTime(recorded.recordedAt) ?? '']}>
        <p className="m-0 px-3.5 py-2.5 text-meta">
          <b>{recorded.review.actor}</b>: {recorded.review.rationale}
          {round.feedback && <span className="block text-ink-2">Started from the feedback: {round.feedback}</span>}
        </p>
      </Sheet>
      <ReviewSections proposal={recorded.state} draft={draft} changed={changed} names={names} readOnly setDraft={() => undefined} />
    </>
  );
}
