import { useState } from 'react';
import { api } from '../api';
import { useRun } from '../context';
import { label } from '../meta';
import { Button, Callout, Card, CountStrip, countBy, cx, Empty, INPUT, ITEM, Lead, PANEL, Pill, Reqs, tone } from '../ui';
import { StepPage } from './StepPage';

export function ClarifyStep() {
  const { detail, caseName, run, reload } = useRun();
  const asked = detail.issues.filter((i) => i.question !== null);
  const recorded = detail.issues.filter((i) => i.question === null);
  const editable = detail.state === 'awaiting_answers' || (detail.phase === 'build' && (detail.state === 'failed' || detail.state === 'interrupted'));
  const given = new Map((detail.answers ?? []).map((a) => [a.question, a.answer]));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valueOf = (id: string, question: string | null) => draft[id] ?? given.get(question ?? '') ?? '';
  const filled = asked.filter((i) => valueOf(i.id, i.question).trim() !== '').length;

  const submit = async () => {
    setBusy(true);
    try {
      await api.answer(caseName, run, asked.map((i) => ({ issueId: i.id, answer: valueOf(i.id, i.question) })));
      setError(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepPage step="1-clarify">
      <CountStrip items={[
        ...countBy(detail.issues, (i) => i.kind).map(([k, n]) => ({ label: label(k), value: n, t: tone('kind', k) })),
        { label: 'đã trả lời', value: detail.answers?.length ?? 0, t: 'ok' as const },
      ]} />

      {editable && (
        <Callout lamp="yellow" label="Chờ BA">
          <b>BA cần trả lời trước khi chạy bước 2–8.</b> Trả lời câu nào biết chắc; câu để trống được coi là chưa trả lời. Không bịa business fact.
        </Callout>
      )}

      {detail.issues.length === 0 ? <Empty>Bước 1 chưa có issue nào.</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {asked.map((i) => (
            <article key={i.id} className={ITEM}>
              <header className="flex flex-wrap items-center gap-1.5">
                <code className="font-mono text-meta font-bold">{i.id}</code>
                <Pill t={tone('kind', i.kind)}>{label(i.kind)}</Pill>
                <Pill>{label(i.neededBy)}</Pill>
                <Reqs ids={i.requirementIds} />
              </header>
              <p className="text-lead font-bold leading-snug">{i.question}</p>
              <p className="text-body text-ink-2"><Lead>Chưa rõ</Lead>{i.summary}</p>
              <p className="text-body text-ink-2"><Lead>Ảnh hưởng</Lead>{i.affects}</p>
              {editable ? (
                <textarea rows={2} aria-label={`Câu trả lời của BA cho ${i.id}`} placeholder="Câu trả lời của BA…" value={valueOf(i.id, i.question)} onChange={(e) => setDraft({ ...draft, [i.id]: e.target.value })}
                  className={cx(INPUT, 'resize-y')} />
              ) : given.has(i.question ?? '') ? (
                <p className="rounded-md bg-ok-soft px-3 py-2.5 font-bold text-ok">{given.get(i.question ?? '')}</p>
              ) : (
                <p className="rounded-md bg-plate-2 px-3 py-2 text-body text-muted">Chưa trả lời: bước 2–7 coi đây là điểm chưa biết.</p>
              )}
            </article>
          ))}
        </div>
      )}

      {editable && (
        <div className={cx(PANEL, 'sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3.5 px-4 py-3')}>
          <span className="font-display text-meta font-bold uppercase tracking-widest">{filled}/{asked.length} câu đã có câu trả lời</span>
          {error && <span className="text-lamp-red">{error}</span>}
          <Button variant="signal" disabled={busy || detail.job !== null} onClick={submit}>{busy ? 'Đang gửi…' : 'Gửi và chạy bước 2–8'}</Button>
        </div>
      )}

      {recorded.length > 0 && (
        <Card title={`Design alternative · ${recorded.length}`} sub="Được ghi nhận để xem ở review, không hỏi BA (report 4.2).">
          <ul className="grid list-disc gap-2 pl-5">
            {recorded.map((i) => <li key={i.id}><code className="font-mono text-meta font-bold">{i.id}</code> {i.summary} <Reqs ids={i.requirementIds} /></li>)}
          </ul>
        </Card>
      )}
    </StepPage>
  );
}
