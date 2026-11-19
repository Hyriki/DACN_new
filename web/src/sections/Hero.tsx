import type { MappingOutput, RunDetail } from '../api';
import { useFile, useRun } from '../context';
import { fmtMs, fmtNum, STOP_LABEL } from '../meta';
import { Button, cx, DISPLAY, Lamp, StateBadge } from '../ui';

// The opening statement, after the reference's hero: one headline made of the run's own numbers on
// the left, what the system is and where the run stands on the right.

export function Hero({ onPick }: { onPick: (id: string) => void }) {
  const { detail, input, caseName } = useRun();
  const map = useFile<MappingOutput>(detail.summary?.rows.some((r) => r.step === '4-mapping') ? '4-mapping/output.json' : null);
  const rows = detail.summary?.rows ?? [];
  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
  const req = input ? input.functional_requirements.length + input.non_functional_requirements.length + input.constraints.length : null;
  const comps = detail.model?.components.length;

  const headline = comps !== undefined
    ? <>{req} requirement thành {comps} component.</>
    : detail.state === 'awaiting_answers' ? <>{req} requirement chờ BA trả lời.</>
    : detail.state === 'running' ? <>{req ?? '…'} requirement đang chạy qua pipeline.</>
    : <>{req ?? '…'} requirement, chưa có model.</>;

  const failure = failureOf(detail);

  return (
    <>
    <section className="grid items-start gap-10 pb-14 pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14 lg:pt-20">
      <h1 className={cx(DISPLAY, 'text-[clamp(3rem,7vw,6rem)] leading-[0.95] text-ink')}>{headline}</h1>
      <div className="grid gap-5 lg:pt-3">
        <p className="text-lead text-ink-2">
          <b className="text-ink">{input?.title ?? caseName}.</b> {input?.context}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={detail.state} />
          {detail.model && <span className="font-mono text-meta text-ink-2">rev {detail.model.revision} · {STOP_LABEL[detail.model.stopped] ?? detail.model.stopped}</span>}
        </div>
        <p className="font-mono text-meta text-muted">
          {total.calls} LLM call · {fmtNum(total.tokens)} token · {fmtMs(total.ms)}
          {map ? ` · coverage ${map.coverage.mapped}/${map.coverage.targets}` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {detail.hasSvg && <Button variant="primary" onClick={() => onPick('8-render')}>Xem diagram</Button>}
          {detail.state === 'awaiting_answers' && <Button variant="primary" onClick={() => onPick('1-clarify')}>Trả lời câu hỏi</Button>}
          <code className="rounded-[3px] bg-enamel px-3 py-2 font-mono text-meta text-enamel-plate">
            <span className="text-lamp-yellow">pnpm run-case</span> {caseName}
          </code>
        </div>
      </div>
    </section>
    {failure && (
      <div role="alert" className="mb-10 flex items-start gap-3 rounded-md border-2 border-enamel bg-enamel px-5 py-4 text-enamel-plate">
        <Lamp color="red" className="mt-1.5 size-3.5" />
        <div className="min-w-0">
          <p className="font-display text-subheading font-bold uppercase tracking-[0.04em] text-white">{failure.title}</p>
          <p className="mt-1 break-words font-mono text-meta">{failure.message}</p>
          {failure.hint && <p className="mt-2 text-meta text-relay-ink-2">{failure.hint}</p>}
        </div>
      </div>
    )}
    </>
  );
}

/** Why a run stopped, from the failed step's blocking findings or, for a crash, the log's Error line. */
function failureOf(detail: RunDetail): { title: string; message: string; hint?: string } | null {
  if (detail.state !== 'failed' && detail.state !== 'interrupted') return null;
  // A crash (uncaught error) never writes status: failed, so the run reads as interrupted; its log says why.
  const logError = detail.log.split('\n').reverse().find((l) => /^\s*(Error|\w+Error):/.test(l))?.trim();
  if (detail.state === 'interrupted' && !logError) return { title: 'Run bị dừng giữa chừng', message: 'Process run-case không còn chạy (bị dừng, hoặc server khởi động lại).', hint: 'Bấm “Chạy mới” để chạy lại.' };
  const failed = detail.summary?.rows.find((r) => !r.ok);
  const blocking = detail.findings.flatMap((g) => g.findings.map((f) => ({ ...f, step: g.step }))).filter((f) => f.severity === 'blocking');
  const message = blocking[0] ? `${blocking[0].ruleId}: ${blocking[0].message}` : logError ?? 'Không rõ lỗi; xem console.log của run.';
  const auth = /HTTP 401|Invalid Authentication|Missing required environment/.test(message);
  return {
    title: failed ? `Run dừng ở bước ${failed.step}` : 'Run dừng trước khi ghi kết quả',
    message,
    ...(auth ? { hint: 'Cấu hình LLM trong .env (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL) chưa dùng được: thiếu biến hoặc key bị provider từ chối. Sửa .env rồi bấm “Chạy mới”.' } : {}),
  };
}
