import type { OpenQuestion } from '../../api/types';
import { useRun } from '../../run/context';
import { Sheet } from '../../ui';

// The BA questions that are still unanswered and so may change the model. A question the pipeline
// went on with by assuming its recommended option shows that assumption. Focusing a component in
// the diagram narrows the list to the questions that touch it.

interface OpenQuestionsProps {
  /** Component names by id. */
  names: Map<string, string>;
  /** The component focused in the diagram, if any. */
  focus: string | null;
  onFocus: (id: string | null) => void;
}

const LINK = 'border-0 bg-transparent p-0 font-semibold underline underline-offset-2';

export function OpenQuestions({ names, focus, onFocus }: OpenQuestionsProps) {
  const { detail, go } = useRun();
  // Runs made before run-case wrote openQuestions have none to show; that is not the same as zero.
  const recorded = detail.model?.openQuestions !== undefined;
  const open = detail.model?.openQuestions ?? [];
  const shown = focus ? open.filter((q) => q.componentIds.includes(focus)) : open;
  const assumedCount = open.filter((q) => q.assumedAnswer).length;
  const nothing = !recorded ? 'Run này được tạo trước khi model.json ghi open question, nên không biết còn câu nào mở. Xem các câu hỏi ở Clarify.'
    : open.length === 0 ? 'Không còn câu hỏi nào; diagram không chờ thêm thông tin từ BA.'
    : 'Không có câu hỏi nào chạm vào component này.';

  return (
    <Sheet className="flex min-h-0 flex-col lg:flex-shrink">
      <div className="flex flex-none flex-wrap items-baseline justify-between gap-x-2.5 gap-y-1 border-b border-line px-3.5 pb-2 pt-2.5">
        <h2 className="m-0 text-lead font-semibold">
          {recorded ? <><span className={open.length ? 'text-wait' : ''}>{open.length}</span> câu hỏi mở cho BA</> : 'Câu hỏi mở cho BA'}
          {assumedCount > 0 && <span className="ml-2 font-mono text-tag font-normal text-wait">{assumedCount} đang dùng giả định</span>}
        </h2>
        <button type="button" onClick={() => go('1-clarify')} className={`${LINK} text-meta`}>Xem ở Clarify</button>
      </div>
      {focus && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-accent-soft px-3.5 py-1.5 text-meta">
          <span>Đang lọc theo <b className="font-semibold">{focus} {names.get(focus)}</b>: {shown.length} câu</span>
          <button type="button" onClick={() => onFocus(null)} className={`${LINK} text-accent`}>bỏ lọc</button>
        </div>
      )}
      {shown.length === 0 ? <p className="m-0 px-3.5 py-3 text-ink-2">{nothing}</p> : (
        <ul className="m-0 max-h-[340px] min-h-0 list-none overflow-auto p-0 lg:max-h-none">
          {shown.map((q) => <QuestionItem key={q.id} question={q} />)}
        </ul>
      )}
    </Sheet>
  );
}

function QuestionItem({ question: q }: { question: OpenQuestion }) {
  const from = q.requirementIds.join(' ') || 'không có nguồn';
  const touches = q.componentIds.length ? ` → ${q.componentIds.join(' · ')}` : '';
  return (
    <li className="grid grid-cols-[34px_minmax(0,1fr)] gap-2.5 border-b border-line-2 px-3.5 py-2">
      <span className="h-[22px] self-start rounded-[2px] border-[1.5px] border-wait text-center font-mono text-meta font-semibold leading-[19px] text-wait">{q.id}</span>
      <span className="min-w-0">
        <span className="clamp-2" title={q.question}>{q.question}</span>
        {q.assumedAnswer && <span className="mt-0.5 block text-meta text-wait" title={q.assumedAnswer}>Giả định: {q.assumedAnswer}</span>}
        <span className="mt-px block font-mono text-tag text-muted">{from}{touches}</span>
      </span>
    </li>
  );
}
