import type { Issue } from '../../api/types';
import { label } from '../../pipeline/format';
import { useRun } from '../../run/context';
import { Button, cx, INPUT, Req, Sheet, TAG } from '../../ui';

interface QuestionCardProps {
  issue: Issue;
  /** Position among the asked questions, 0-based, and how many there are. */
  index: number;
  total: number;
  value: string;
  /** False once the run no longer takes answers: the answer is shown, not edited. */
  editable: boolean;
  onType: (text: string) => void;
  /** The neighbours, for the two buttons; undefined at either end. */
  prev?: Issue;
  next?: Issue;
  onPick: (id: string) => void;
}

/** One question with why it is asked, the requirement it comes from, and the BA's answer. */
export function QuestionCard({ issue, index, total, value, editable, onType, prev, next, onPick }: QuestionCardProps) {
  const sources = issue.requirementIds;
  return (
    <Sheet strip={[`${issue.id} · ${label(issue.kind)} · cần cho ${label(issue.neededBy)}`, `${index + 1} / ${total}`]}>
      <div className="grid gap-3 px-[18px] pb-[18px] pt-4">
        <h2 className="m-0 text-head font-semibold tracking-[-0.015em]">{issue.question}</h2>
        <p className="m-0 text-ink-2"><b className="font-semibold text-ink">Vì sao hỏi.</b> {issue.summary}</p>
        {sources.slice(0, 2).map((id) => <SourceRequirement key={id} id={id} />)}
        {sources.length > 2 && <OtherSources ids={sources.slice(2)} />}

        {editable ? (
          <>
            <label htmlFor="answer" className="text-meta font-semibold">Câu trả lời của BA</label>
            <textarea id="answer" key={issue.id} rows={3} value={value} onChange={(e) => onType(e.target.value)}
              placeholder="Để trống nếu chưa biết: câu này thành open question và được đánh dấu trên diagram."
              className={cx(INPUT, '-mt-1.5 resize-none !border-accent')} />
          </>
        ) : (
          <div>
            <div className="text-meta font-semibold">Câu trả lời của BA</div>
            {value
              ? <p className="m-0 mt-1 border-[1.5px] border-ink bg-sheet px-3 py-2 font-medium">{value}</p>
              : <p className="m-0 mt-1 font-mono text-meta text-wait">chưa trả lời · đang là open question</p>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button disabled={!prev} onClick={() => prev && onPick(prev.id)}><span aria-hidden>←</span> {prev?.id ?? 'Trước'}</Button>
          <Button variant="ink" disabled={!next} onClick={() => next && onPick(next.id)}>
            {next ? `Sang ${next.id}` : 'Hết câu hỏi'} <span aria-hidden>→</span>
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/** The requirement a question comes from, in full: title, text, acceptance criteria. */
function SourceRequirement({ id }: { id: string }) {
  const r = useRun().requirement(id);
  return (
    <div className="rounded-[2px] border border-line bg-wash px-3.5 pb-3 pt-2.5">
      <div className={TAG}>NGUỒN · {id}</div>
      {!r ? <div className="text-ink-2">Không có trong input.</div> : (
        <>
          {r.title && <div className="font-semibold">{r.title}</div>}
          <div className="text-ink-2">{r.text}</div>
          {r.acceptance_criteria.length > 0 && (
            <ul className="m-0 mt-1 list-disc pl-[18px] text-ink-2">{r.acceptance_criteria.map((c, k) => <li key={k}>{c}</li>)}</ul>
          )}
        </>
      )}
    </div>
  );
}

function OtherSources({ ids }: { ids: string[] }) {
  const { requirement } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-meta text-ink-2">
      Nguồn khác: {ids.map((id) => <Req key={id} id={id} requirement={requirement} />)}
    </div>
  );
}
