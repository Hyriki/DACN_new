import type { IntegrationStatus } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Cells } from '../../ui';
import { styleText } from './labels';

/** What stage 4.7 works on: the revision, its Human Review, the 4.5 selection, the 4.6 style, the last computation and decision. */
export function IntegrationReadiness({ status }: { status: IntegrationStatus }) {
  const style = status.readiness.style;
  const last = status.decisions.at(-1);
  return (
    <Cells items={[
      { label: 'REVISION', value: status.revision === null ? 'no model' : `rev ${status.revision}` },
      { label: 'HUMAN REVIEW (4.4)', value: status.accepted ? 'Accepted' : 'Not accepted', tone: status.accepted ? undefined : 'wait' },
      {
        label: 'QUANTA (4.5)',
        value: status.readiness.selectionId ? `CURRENT · ${status.readiness.groups.length} quanta` : 'no CURRENT selection',
        tone: status.readiness.selectionId ? undefined : 'wait',
      },
      {
        label: 'STYLE (4.6)',
        value: style?.status === 'approved' ? `approved · ${styleText(style.l1 ?? 'unknown')}` : 'unknown · provisional',
        tone: style?.status === 'approved' ? undefined : 'wait',
      },
      { label: 'COMPUTED', value: fmtTime(status.output?.computedAt ?? null) ?? '–', tone: status.output ? undefined : 'muted' },
      {
        label: 'DECISION',
        value: last ? `${last.decision === 'HUMAN_APPROVED' ? (last.provisional ? 'approved · provisional' : 'approved') : 'rejected'}${last.current ? '' : ' · STALE'}` : 'none',
        tone: last && last.current ? undefined : 'muted',
      },
    ]} />
  );
}
