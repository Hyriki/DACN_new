import type { RestructureOutput } from '../../api/types';
import { Loading } from '../../layout/Page';
import { StepPage } from '../../layout/StepPage';
import { rowOf, STOP_LABEL } from '../../pipeline/status';
import { NONE, ROW } from '../../records/table';
import { useRun } from '../../run/context';
import { useComponentsAt, useFile } from '../../run/files';
import { cx, Empty, Tabs } from '../../ui';
import { LoopNotRun, useLoopRevision, type LoopScreenProps } from '../../layout/loop-revision';
import { ChangeLog } from './ChangeLog';
import { plural } from '../../pipeline/format';

const STEP = '7-restructure';

/** Step 7 on one revision: the patches that turned it into the next one, and the issues they answer. */
export function RestructureScreen({ rev: asked }: LoopScreenProps) {
  const { detail } = useRun();
  const { rev, picker } = useLoopRevision(STEP, asked);
  // Only a pass the summary lists wrote output: the last revision usually has none (the loop stopped there).
  const ran = rev !== undefined && rowOf(detail, STEP, rev) !== undefined;
  const out = useFile<RestructureOutput>(ran ? `${STEP}/rev-${rev}/output.json` : null);
  const before = useComponentsAt(rev ?? 0);
  if (rev === undefined) return <LoopNotRun step={STEP} />;
  if (out === undefined) return <StepPage step={STEP} rev={rev} right={picker} title="Restructure"><Loading /></StepPage>;
  if (out === null) {
    const why = detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : 'no issues left';
    return (
      <StepPage step={STEP} rev={rev} right={picker} rawPath={null} title="No restructure on this revision"
        lead={`The loop stopped at revision ${rev}: ${why}. Step 8 draws this revision.`}>
        <Empty>No patches at rev {rev}.</Empty>
      </StepPage>
    );
  }

  const names = new Map([...(before ?? []), ...out.model.components].map((c) => [c.id, c.name]));
  const answered = out.issues.length - out.openIssueIds.length;
  return (
    <StepPage step={STEP} rev={rev} right={picker} title={`${plural(out.changes.length, 'patch', 'patches')}: rev ${rev} → rev ${out.model.revision}`}
      lead={`${answered}/${out.issues.length} issues from steps 4–6 are answered by a change. The LLM only proposes; code checks references, assigns IDs and writes the change log. The new model has ${plural(out.model.components.length, 'component')} and ${plural(out.model.relationships.length, 'dependency', 'dependencies')}.`}>
      <Tabs tabs={[
        { id: 'changes', label: 'Change log', count: out.changes.length, content: <ChangeLog changes={out.changes} names={names} /> },
        { id: 'issues', label: 'Input issues', count: out.issues.length, content: <IssueList out={out} /> },
        { id: 'questions', label: 'Questions for the Solution Architect', count: out.questions?.length ?? 0, content: <QuestionList out={out} /> },
      ]} />
    </StepPage>
  );
}

/** The issues the pass was given, and whether a change answered each. */
const IssueList = ({ out }: { out: RestructureOutput }) => (
  <ul className="m-0 list-none p-0">
    {out.issues.map((i) => {
      const open = out.openIssueIds.includes(i.id);
      return (
        <li key={i.id} className={cx(ROW, 'grid-cols-[56px_96px_minmax(0,1fr)_auto]')}>
          <span className="font-mono text-tag font-medium">{i.id}</span>
          <span className="font-mono text-tag text-muted">{i.source}</span>
          <span>{i.text}</span>
          <span className={cx('font-mono text-tag', open ? 'text-wait' : 'text-muted')}>{open ? 'open' : 'answered'}</span>
        </li>
      );
    })}
  </ul>
);

function QuestionList({ out }: { out: RestructureOutput }) {
  const questions = out.questions ?? [];
  if (questions.length === 0) return <p className={NONE}>This pass asked no further questions.</p>;
  return (
    <ul className="m-0 list-none p-0">
      {questions.map((q) => (
        <li key={q.issueId} className={cx(ROW, 'grid-cols-[56px_minmax(0,1fr)]')}>
          <span className="font-mono text-tag font-medium text-wait">{q.issueId}</span>
          <span>{q.question}</span>
        </li>
      ))}
    </ul>
  );
}
