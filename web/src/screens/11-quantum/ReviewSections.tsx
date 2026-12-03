import type { Dispatch, SetStateAction } from 'react';
import type { QuantumProposal } from '../../api/types';
import { EdgeModes } from './EdgeModes';
import { KeepApartEditor } from './KeepApartEditor';
import { LabelsEditor } from './LabelsEditor';
import { OutsideNotes } from './OutsideNotes';
import { RequirementsList } from './RequirementsList';
import type { ReviewDraft } from './review-form';
import { StoresList } from './StoresList';

interface Props {
  /** The round's prefill, or the reviewed state of a recorded round. */
  proposal: QuantumProposal;
  draft: ReviewDraft;
  changed: { edges: Set<string>; labels: Set<string> };
  names: Map<string, string>;
  readOnly: boolean;
  setDraft: Dispatch<SetStateAction<ReviewDraft>>;
}

/** Steps 2–5 of one round, in the order the reviewer works through them. */
export function ReviewSections({ proposal, draft, changed, names, readOnly, setDraft }: Props) {
  return (
    <>
      <RequirementsList requirements={proposal.requirements} names={names} />
      <EdgeModes edges={proposal.edges} modes={draft.modes} changed={changed.edges} names={names} readOnly={readOnly}
        onChange={(id, mode) => setDraft((d) => ({ ...d, modes: { ...d.modes, [id]: mode } }))} />
      <LabelsEditor labels={proposal.labels} drafts={draft.labels} changed={changed.labels} components={proposal.components} readOnly={readOnly}
        onChange={(id, label) => setDraft((d) => ({ ...d, labels: { ...d.labels, [id]: label } }))} />
      <div className="grid items-start gap-3.5 xl:grid-cols-2">
        <StoresList stores={proposal.stores} keepShared={draft.keepShared} names={names} readOnly={readOnly}
          onChange={(id, keep) => setDraft((d) => ({ ...d, keepShared: { ...d.keepShared, [id]: keep } }))} />
        <KeepApartEditor pairs={draft.keepApart} components={proposal.components} readOnly={readOnly}
          onChange={(keepApart) => setDraft((d) => ({ ...d, keepApart }))} />
      </div>
      <OutsideNotes externalSystems={proposal.externalSystems} notes={proposal.notes} />
    </>
  );
}
