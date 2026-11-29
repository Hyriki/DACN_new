import type { Issue } from '../../api/types';
import { cx, Sheet } from '../../ui';

interface QuestionListProps {
  asked: Issue[];
  recorded: Issue[];
  /** Id of the question open on the right. */
  currentId: string;
  isAnswered: (issue: Issue) => boolean;
  onPick: (id: string) => void;
}

/** Every question of step 1 on one line each; the box is filled once it has an answer. */
export function QuestionList({ asked, recorded, currentId, isAnswered, onPick }: QuestionListProps) {
  return (
    <Sheet>
      <ul className="m-0 max-h-[52vh] list-none overflow-auto p-0">
        {asked.map((i) => (
          <li key={i.id} className="border-b border-line-2">
            <QuestionRow issue={i} on={i.id === currentId} done={isAnswered(i)} onPick={() => onPick(i.id)} />
          </li>
        ))}
      </ul>
      <Recorded issues={recorded} />
    </Sheet>
  );
}

function QuestionRow({ issue, on, done, onPick }: { issue: Issue; on: boolean; done: boolean; onPick: () => void }) {
  const box = done ? (on ? 'border-accent bg-accent' : 'border-ink bg-ink') : on ? 'border-accent' : 'border-ink';
  const sources = issue.requirementIds;
  return (
    <button type="button" aria-current={on} onClick={onPick}
      className={cx('grid h-[39px] w-full grid-cols-[18px_30px_minmax(0,1fr)_auto] items-center gap-2.5 border-0 px-3.5 text-left', on ? 'bg-accent-soft' : 'bg-sheet hover:bg-wash')}>
      <span role="img" aria-label={done ? 'đã trả lời' : 'chưa trả lời'} className={cx('size-3.5 rounded-[2px] border-[1.5px]', box)} />
      <span className={cx('font-mono text-meta font-semibold', on && 'text-accent')}>{issue.id}</span>
      <span className={cx('truncate', on && 'font-semibold')}>{issue.question}</span>
      <span className="font-mono text-tag text-muted">
        {sources.slice(0, 2).join(' ') || '–'}{sources.length > 2 ? ` +${sources.length - 2}` : ''}
      </span>
    </button>
  );
}

/** Design alternatives: noted, never asked. */
export function Recorded({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="m-0 grid list-none gap-1 px-3.5 py-2.5">
      {issues.map((i) => (
        <li key={i.id} className="text-meta text-ink-2">
          <b className="font-mono font-semibold text-ink">{i.id}</b> · design alternative, chỉ ghi nhận: {i.summary}
        </li>
      ))}
    </ul>
  );
}
