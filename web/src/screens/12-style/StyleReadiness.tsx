import type { StyleStatus } from '../../api/types';
import { fmtTime, plural } from '../../pipeline/format';
import { OneLine } from '../../layout/OneLine';
import { Cells } from '../../ui';

const FROM = { stage_4_5: 'Stage 4.5 (confirmed selection)', given: 'Grouped by hand' } as const;

/** What stage 4.6 works on: the revision, its Human Review, where the quanta came from, when it was computed. */
export function StyleReadiness({ status }: { status: StyleStatus }) {
  const profile = status.profile;
  return (
    <Cells items={[
      { label: 'REVISION', value: status.revision === null ? 'no model' : `rev ${status.revision}` },
      { label: '4.4 REVIEW', value: status.accepted ? 'Accepted' : 'Not accepted', tone: status.accepted ? undefined : 'wait' },
      { label: 'QUANTA FROM', value: <OneLine text={profile ? `${FROM[profile.groupsFrom]} · ${plural(profile.groups.length, 'quantum', 'quanta')}` : 'Not computed yet'} />, tone: profile ? undefined : 'muted' },
      { label: 'COMPUTED', value: fmtTime(profile?.computedAt ?? null) ?? '–', tone: profile ? undefined : 'muted' },
      { label: 'DECISIONS', value: <OneLine text={status.decisions.length ? `${status.decisions.length} · last ${status.decisions.at(-1)!.decision === 'HUMAN_APPROVED' ? 'approved' : 'rejected'}` : 'none'} />, tone: status.decisions.length ? undefined : 'muted' },
    ]} />
  );
}
