import type { DeploymentStatus } from '../../api/types';
import { Sheet } from '../../ui';

/** Step 1 questions needed `later`: the facts call reads them, with an assumed answer marked as an assumption. */
export function LaterQuestions({ questions }: { questions: DeploymentStatus['laterQuestions'] }) {
  if (questions.length === 0) return null;
  return (
    <Sheet strip={['Questions parked for deployment (step 1)', `${questions.length}`]}>
      <ul className="m-0 grid list-none gap-1.5 p-0 px-3.5 py-2.5 text-meta">
        {questions.map((q) => (
          <li key={q.id}>
            <span className="font-mono text-tag text-muted">{q.id} · {q.requirementIds.join(', ')}</span> {q.question}
            <span className="block text-ink-2">
              {q.answer !== null ? `Answer: ${q.answer}` : q.assumedAnswer !== null ? <><b className="text-wait">Assumed, not confirmed:</b> {q.assumedAnswer}</> : 'No answer yet.'}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
