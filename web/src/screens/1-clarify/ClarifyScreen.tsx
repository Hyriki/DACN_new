import { useState } from 'react';
import { BottomBar, Scroll } from '../../layout/Page';
import { useRun } from '../../run/context';
import { Button, cx, Empty, PageHead, Sheet } from '../../ui';
import { QuestionCard } from './QuestionCard';
import { QuestionList, Recorded } from './QuestionList';
import { useAnswers, type Answers } from './useAnswers';

// Step 1: the questions the LLM asks the BA instead of guessing. The list is on the left, one
// question at a time on the right, and the bar at the bottom sends the answers and starts steps 2-9.

export function ClarifyScreen() {
  const { detail } = useRun();
  const answers = useAnswers();
  const { asked, recorded, editable } = answers;
  const [picked, setPicked] = useState<string | null>(null);
  const index = Math.max(0, asked.findIndex((i) => i.id === picked));
  const current = asked[index];
  const ran = detail.summary?.rows.some((r) => r.step === '1-clarify') ?? false;

  const head = (
    <PageHead tag="Bước 1 · Clarify · report 4.2"
      title={asked.length ? `${asked.length} câu hỏi cho BA` : ran ? 'Không có câu hỏi cho BA' : 'Clarify chưa chạy'}
      lead={editable
        ? 'LLM hỏi chỗ thiếu business fact thay vì đoán. Pipeline dừng ở đây cho tới khi bạn gửi.'
        : 'LLM hỏi chỗ thiếu business fact thay vì đoán. Câu chưa trả lời đi tiếp thành open question của model.'} />
  );

  if (!current) {
    return (
      <>
        <Scroll>
          {head}
          <Empty>{detail.state === 'running' ? 'Bước 1 đang chạy…' : 'Không có câu hỏi nào để trả lời.'}</Empty>
          {recorded.length > 0 && <Sheet><Recorded issues={recorded} /></Sheet>}
        </Scroll>
        {editable && <BottomBar><SendButton answers={answers} text="Chạy bước 2–9" /></BottomBar>}
      </>
    );
  }

  return (
    <>
      <Scroll className="lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-x-6">
        <div className="grid min-w-0 gap-3">
          {head}
          <QuestionList asked={asked} recorded={recorded} currentId={current.id} isAnswered={answers.isAnswered} onPick={setPicked} />
        </div>
        <QuestionCard issue={current} index={index} total={asked.length} value={answers.valueOf(current)} editable={editable}
          onType={(text) => answers.type(current, text)} prev={asked[index - 1]} next={asked[index + 1]} onPick={setPicked} />
      </Scroll>
      <AnswerBar answers={answers} />
    </>
  );
}

/** Under the questions: how many are answered, and the button that sends them. */
function AnswerBar({ answers }: { answers: Answers }) {
  const { asked, editable, isAnswered, error } = answers;
  const count = asked.filter(isAnswered).length;
  return (
    <BottomBar>
      <div role="img" aria-label={`${count} trên ${asked.length} câu đã trả lời`} className="flex flex-wrap gap-[3px]">
        {asked.map((i) => <span key={i.id} className={cx('h-2.5 w-[22px] border-[1.5px]', isAnswered(i) ? 'border-accent bg-accent' : 'border-rule bg-sheet')} />)}
      </div>
      <span>
        <b className="font-semibold">{count}/{asked.length} đã trả lời.</b>{' '}
        <span className="text-ink-2">
          {editable ? 'Gửi lúc nào cũng được; câu bỏ trống thành open question.' : 'Run này đã qua bước trả lời; muốn trả lời thêm thì tạo run mới.'}
        </span>
      </span>
      {error && <span role="alert" className="text-bad">{error}</span>}
      {editable && <SendButton answers={answers} text="Gửi và chạy bước 2–9" />}
    </BottomBar>
  );
}

function SendButton({ answers, text }: { answers: Answers; text: string }) {
  const { detail } = useRun();
  return (
    <Button variant="accent" size="lg" disabled={answers.sending || detail.job !== null} onClick={answers.submit} className="ml-auto">
      {answers.sending ? 'Đang gửi…' : text} <span aria-hidden>→</span>
    </Button>
  );
}
