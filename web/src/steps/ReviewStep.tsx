import { useState } from 'react';
import { api, type Finding } from '../api';
import { useRun } from '../context';
import { STOP_LABEL } from '../meta';
import { Button, Card, cx, Empty, FindingList, Ids, Lamp, Pill, tone } from '../ui';
import { ComponentMap } from '../ComponentMap';
import { DiagramViewer } from './RenderStep';
import { StepPage } from './StepPage';

export function ReviewStep() {
  const { detail, caseName, run, reload } = useRun();
  const pkg = detail.package;
  const [comment, setComment] = useState('');
  const [findings, setFindings] = useState<Finding[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!pkg?.rendered) return <StepPage step="9-review" rawPath={null}><Empty>Chưa có package để review: cần diagram của bước 8.</Empty></StepPage>;
  const latest = detail.reviews.filter((r) => r.revision === pkg.revision).at(-1);

  const send = async (decision: 'accept' | 'reject') => {
    setBusy(true);
    try {
      const res = await api.review(caseName, run, { revision: pkg.revision, decision, comment });
      setFindings(res.findings);
      setError(null);
      if (res.ok) setComment('');
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepPage step="9-review" rawPath={detail.reviews.length ? '9-review/reviews.json' : null}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(330px,1fr)]">
        {detail.model ? <Card><ComponentMap compact maxHeight={480} components={detail.model.components} relationships={detail.model.relationships} /></Card> : <DiagramViewer compact tall />}
        <Card title={`Package revision ${pkg.revision}`} sub={`Vòng lặp dừng: ${STOP_LABEL[pkg.stopped] ?? pkg.stopped}`} className="grid gap-3">
          <div className={cx('flex items-center justify-center gap-2.5 rounded-md bg-relay p-4 font-display text-xl font-bold uppercase tracking-[0.08em]', latest ? 'text-white' : 'text-relay-ink-2')}>
            <Lamp color={latest ? (latest.decision === 'accept' ? 'green' : 'red') : 'off'} className="size-4" />
            {latest ? `${latest.decision === 'accept' ? 'Accepted' : 'Rejected'} (${latest.id})` : 'Chưa có quyết định'}
          </div>
          {pkg.openIssueIds.length > 0 && <p className="text-[13px]">Issue còn mở đi kèm revision: <Ids ids={pkg.openIssueIds} kind="issue" /></p>}
          <textarea rows={3} placeholder="Comment (khi reject: cần đổi gì)" value={comment} onChange={(e) => setComment(e.target.value)}
            className="w-full resize-y rounded-md border-2 border-line bg-plate px-3 py-2.5 text-ink focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-lamp-yellow/45" />
          <div className="flex flex-wrap gap-2.5">
            <Button variant="accept" disabled={busy || detail.state === 'running'} onClick={() => send('accept')}>Accept revision {pkg.revision}</Button>
            <Button variant="reject" disabled={busy || detail.state === 'running'} onClick={() => send('reject')}>Reject</Button>
          </div>
          {error && <p className="text-[13px] text-bad">{error}</p>}
          {findings.length > 0 && <FindingList findings={findings} />}
          <p className="text-[13px] text-muted">Quyết định chỉ áp dụng cho revision đang vẽ (report 4.3.6). Mỗi lần gửi thêm một record; record cũ được giữ.</p>
        </Card>
      </div>

      {detail.reviews.length > 0 && (
        <Card title={`Lịch sử review · ${detail.reviews.length}`}>
          <ol className="grid gap-2">
            {[...detail.reviews].reverse().map((r) => (
              <li key={r.id} className={cx('grid gap-1 rounded-md border-l-[6px] bg-plate-2 px-3 py-2.5', r.decision === 'accept' ? 'border-l-lamp-green' : 'border-l-lamp-red')}>
                <header className="flex flex-wrap items-center gap-2">
                  <code className="font-mono text-sm font-bold">{r.id}</code><Pill t={tone('status', r.decision)}>{r.decision}</Pill>
                  <span className="text-[13px] text-muted">rev {r.revision} · {new Date(r.reviewedAt).toLocaleString('vi-VN')}</span>
                </header>
                {r.comment && <p>{r.comment}</p>}
              </li>
            ))}
          </ol>
        </Card>
      )}
    </StepPage>
  );
}
