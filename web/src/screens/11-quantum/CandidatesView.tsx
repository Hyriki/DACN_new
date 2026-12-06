import type { QuantumStatus, RoundView } from '../../api/types';
import { Button, Empty } from '../../ui';
import { CountPanel } from './CountPanel';
import { NextRound } from './NextRound';
import { PartitionsPanel } from './PartitionsPanel';
import { SearchSummary } from './SearchSummary';
import { SelectionEditor } from './SelectionEditor';
import { SelectionStatus } from './SelectionStatus';
import { SurfacesPanel } from './SurfacesPanel';
import { TopOptions } from './TopOptions';
import type { QuantumActions } from './useQuantum';

interface Props {
  status: QuantumStatus;
  round: RoundView;
  names: Map<string, string>;
  q: QuantumActions;
  onReview: () => void;
  onStyle: () => void;
}

/** Step 6 of a round: the solver's candidates, the two optional LLM calls, the selection and the next round. Earlier rounds are read-only. */
export function CandidatesView({ status, round, names, q, onReview, onStyle }: Props) {
  if (!round.review) {
    return (
      <Empty>
        <span className="grid justify-items-center gap-2.5">
          <span>Round {round.round} is not recorded yet; the solver runs when its review is recorded.</span>
          <Button variant="accent" onClick={onReview}>Go to the review →</Button>
        </span>
      </Empty>
    );
  }
  const current = round.round === status.currentRound;
  const selectable = current && !!round.options?.leader;
  return (
    <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex min-w-0 flex-col gap-3.5">
        <SearchSummary round={round} />
        <TopOptions round={round} names={names} />
        <PartitionsPanel round={round} current={current} names={names} q={q} />
        <CountPanel round={round} current={current} names={names} q={q} />
        <SurfacesPanel round={round} current={current} names={names} q={q} />
      </div>
      <aside className="flex min-w-0 flex-col gap-3.5">
        <SelectionStatus status={status} names={names} onStyle={onStyle} />
        {selectable && (
          <SelectionEditor key={`${status.revision}-${round.round}`} round={round} components={round.review.state.components}
            actor={round.review.review.actor} q={q} />
        )}
        {!current && <p className="m-0 text-meta text-muted">Round {round.round} is closed: round {status.currentRound} is the current one.</p>}
        {current && <NextRound status={status} q={q} onStarted={onReview} />}
      </aside>
    </div>
  );
}
