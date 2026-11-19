import type { MappingOutput, WorkflowAnalysis } from './api';
import { useFile, useRun } from './context';
import { fmtMs, fmtNum, revisionsOf, rowOf, STEPS, stepMeta, STOP_LABEL } from './meta';
import { ComponentMap } from './ComponentMap';
import { DiagramViewer } from './steps/RenderStep';
import { Button, Card, cx, DISPLAY, PANEL, PANEL_GRID, PH, Stat, StateBadge, Tag } from './ui';

// The landing page of a run: what went in, what came out, what it cost, and how the loop moved.

export function Overview() {
  const { detail, input, go, caseName, run } = useRun();
  const wf = useFile<WorkflowAnalysis>('2-workflows/output.json');
  const map = useFile<MappingOutput>('4-mapping/output.json');
  const rows = detail.summary?.rows ?? [];
  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
  const maxMs = Math.max(1, ...rows.map((r) => r.ms));
  const fr = input?.functional_requirements.length ?? 0;
  const nfr = input?.non_functional_requirements.length ?? 0;
  const con = input?.constraints.length ?? 0;
  const questions = detail.issues.filter((i) => i.question !== null).length;
  const cov = map?.coverage;
  const revs = revisionsOf(detail, '5-interactions');
  const flow = [
    { n: fr + nfr + con, l: 'requirement' },
    { n: wf?.operations.length ?? '–', l: 'operation' },
    { n: detail.model?.components.length ?? '–', l: 'component', hot: true },
    { n: detail.model?.relationships.length ?? '–', l: 'dependency' },
  ];

  return (
    <div className="grid gap-5">
      <section className={cx(PANEL, 'grid items-center gap-8 px-6 py-7 sm:px-9 sm:py-9 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]')}>
        <div className={PANEL_GRID} />
        <div className="relative">
          <Tag dark>{caseName} · run {run}</Tag>
          <h1 className={cx(DISPLAY, 'my-3 text-[clamp(44px,5.4vw,80px)] text-white')}>{input?.title ?? caseName}</h1>
          {input?.context && <p className="clamp-3 max-w-[64ch] text-[15.5px] text-relay-ink-2">{input.context}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <StateBadge state={detail.state} />
            {detail.model && <HeroTag>Revision {detail.model.revision}</HeroTag>}
            {detail.model && <HeroTag>Vòng lặp: {STOP_LABEL[detail.model.stopped] ?? detail.model.stopped}</HeroTag>}
            {detail.reviews.length > 0 && <HeroTag>Review: {detail.reviews.at(-1)!.decision}</HeroTag>}
          </div>
        </div>
        <div aria-hidden className="relative flex flex-wrap items-center gap-y-5 xl:justify-end">
          {flow.map((f, i) => (
            <div key={f.l} className="contents">
              {i > 0 && (
                <span className="relative h-[5px] min-w-4 max-w-12 flex-1 bg-relay-ink">
                  <span className="absolute -top-3 left-1/2 size-3 -translate-x-1/2 rounded-full bg-lamp-red ring-2 ring-relay" />
                </span>
              )}
              <div className={cx('grid min-w-[92px] justify-items-center gap-0.5 rounded border-2 border-[#16201a] px-2.5 py-3 text-[#16201a] shadow-[0_0_0_3px_var(--color-relay)]', f.hot ? 'bg-lamp-yellow' : 'bg-[#eef1ea]')}>
                <b className="font-display text-[38px] font-bold leading-none">{f.n}</b>
                <span className="font-display text-[11.5px] font-bold uppercase tracking-[0.14em] text-[#364239]">{f.l}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Requirements" value={fr + nfr + con} sub={`${fr} FR · ${nfr} NFR · ${con} constraint`} lamp="white" />
        <Stat label="Câu hỏi cho BA" value={questions} sub={`${detail.issues.length} issue · ${detail.answers?.length ?? 0} đã trả lời`} lamp="yellow" />
        <Stat label="Workflows" value={wf?.workflows.length ?? '–'} sub={wf ? `${wf.operations.length} op · ${wf.data.length} data · ${wf.rules.length} rule` : undefined} />
        <Stat label="Coverage" value={cov ? `${cov.mapped}/${cov.targets}` : '–'} sub={cov ? `${cov.covered} covered · ${cov.partial} partial · ${cov.systemWide} system-wide` : undefined} lamp="green" />
        <Stat label="Components" value={detail.model?.components.length ?? '–'} sub={detail.model ? `${detail.model.components.reduce((n, c) => n + c.responsibilities.length, 0)} responsibility` : undefined} lamp="white" />
        <Stat label="LLM calls" value={total.calls} sub={`${fmtNum(total.tokens)} token`} />
        <Stat label="Thời gian LLM" value={fmtMs(total.ms)} sub={`${rows.length} lượt bước`} />
        <Stat label="Issue còn mở" value={detail.model?.openIssueIds.length ?? '–'} sub={detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : undefined} lamp={detail.model?.openIssueIds.length ? 'red' : 'green'} />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Thời gian từng bước" sub="Mỗi thanh là một lượt chạy trong summary.json; bấm để mở output của bước.">
          <div className="grid gap-0.5">
            {rows.map((r, i) => {
              const [key, revPart] = r.step.split('@rev');
              const meta = stepMeta(key!);
              return (
                <button key={i} onClick={() => go(key!, revPart === undefined ? undefined : Number(revPart))}
                  className={cx('grid grid-cols-[130px_minmax(0,1fr)_56px] items-center gap-3 rounded px-2 py-1.5 text-left hover:bg-plate-2 sm:grid-cols-[190px_minmax(0,1fr)_66px]', meta && PH[meta.phase])}>
                  <span className="truncate font-display text-[15px] font-semibold uppercase tracking-[0.06em]">
                    <b className="mr-2 inline-grid size-[22px] place-items-center rounded-full bg-(--ph) font-mono text-[11px] text-white">{meta?.n}</b>
                    {meta?.short}{revPart !== undefined && <em className="ml-1.5 font-mono text-[11.5px] normal-case not-italic tracking-normal text-muted">rev {revPart}</em>}
                  </span>
                  <span className="h-2 overflow-hidden bg-line-2"><i className={cx('block h-full', r.ok ? 'bg-(--ph)' : 'bg-lamp-red')} style={{ width: `${Math.max(2, (r.ms / maxMs) * 100)}%` }} /></span>
                  <span className="text-right font-mono text-[12.5px] text-ink-2">{fmtMs(r.ms)}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="grid gap-5">
          {detail.hasSvg && (
            <Card title="Component diagram" right={<Button onClick={() => go('8-render')}>Mở diagram →</Button>}>
              {detail.model ? <ComponentMap compact maxHeight={320} components={detail.model.components} relationships={detail.model.relationships} /> : <DiagramViewer compact />}
            </Card>
          )}
          {revs.length > 0 && (
            <Card title="Vòng lặp 7 → 5–6" sub="Mỗi lượt bước 7 sửa model theo issue của bước 5–6, rồi bước 5–6 kiểm lại revision mới.">
              <div className={cx('grid gap-2', PH.refine)}>
                {revs.map((rev) => {
                  const r5 = rowOf(detail, '5-interactions', rev);
                  const r6 = rowOf(detail, '6-characteristics', rev);
                  const r7 = rowOf(detail, '7-restructure', rev);
                  return (
                    <div key={rev} className="grid grid-cols-[58px_repeat(3,minmax(0,1fr))] items-stretch gap-1.5">
                      <div className="grid place-items-center rounded bg-(--ph) font-mono text-[13px] font-bold text-white">rev {rev}</div>
                      <LoopCell n={5} onClick={() => go('5-interactions', rev)}>{r5?.summary ?? '–'}</LoopCell>
                      <LoopCell n={6} onClick={() => go('6-characteristics', rev)}>{r6?.summary ?? '–'}</LoopCell>
                      {r7
                        ? <LoopCell n={7} strong onClick={() => go('7-restructure', rev)}>{r7.summary}</LoopCell>
                        : <div className="grid place-items-center rounded border border-dashed border-line px-2.5 py-2 text-[12.5px] text-muted">dừng: {STOP_LABEL[detail.model?.stopped ?? ''] ?? '–'}</div>}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Card title="Các bước của pipeline" sub="Report Figure 4.3. Bấm một bước để xem output thật của nó trong run này.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {STEPS.map((s) => (
            <button key={s.key} onClick={() => go(s.key, s.loop ? revisionsOf(detail, s.key)[0] : undefined)}
              className={cx('relative grid content-start gap-1.5 overflow-hidden rounded-md border border-line bg-plate px-3.5 pb-3.5 pt-4 text-left transition duration-200 ease-signal hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(22,32,26,0.28)]', PH[s.phase])}>
              <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-(--ph)" />
              <span className="font-display text-[34px] font-bold leading-none text-(--ph)">{s.n}</span>
              <span className={cx(DISPLAY, 'text-[19px]')}>{s.title}</span>
              <span className="line-clamp-4 text-[13px] text-muted">{s.what}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

const HeroTag = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border border-relay-line bg-socket px-3 py-1 font-display text-xs font-bold uppercase tracking-[0.12em]">{children}</span>
);

function LoopCell({ n, strong, onClick, children }: { n: number; strong?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cx('rounded px-2.5 py-2 text-left text-[12.5px] leading-snug text-ink-2 hover:border-(--ph)', strong ? 'border-2 border-ink bg-plate' : 'border border-line bg-plate-2')}>
      <b className="mr-1.5 inline-grid size-[18px] place-items-center rounded-full bg-(--ph) font-mono text-[10px] text-white">{n}</b>{children}
    </button>
  );
}
