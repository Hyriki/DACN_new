import type { ReactNode } from 'react';
import type { MappingOutput, Row, WorkflowAnalysis } from './api';
import { useFile, useRun } from './context';
import { fmtMs, fmtNum, revisionsOf, rowOf, statusOf, STEPS, stepMeta, STOP_LABEL, summaryParts, type StepMeta, type StepStatus } from './meta';
import { DiagramViewer } from './steps/RenderStep';
import { Button, Card, cx, DISPLAY, Lamp, PANEL, PANEL_GRID, PH, Stat, StateBadge, STATUS_TEXT, Tag, type LampColor } from './ui';

// The landing page of a run: what went in, what came out, how the 7 -> 5-6 loop moved the model,
// what it cost, and where each step stands. Every figure appears once.

const STATUS_LAMP: Record<StepStatus, LampColor> = { done: 'green', running: 'yellow', waiting: 'yellow', failed: 'red', idle: 'off' };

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
  const answered = detail.answers?.length ?? 0;
  const cov = map?.coverage;
  const open = detail.model?.openIssueIds.length;
  const flow: { n: ReactNode; l: string; sub?: string; hot?: boolean }[] = [
    { n: fr + nfr + con, l: 'requirement', sub: `${fr} FR · ${nfr} NFR · ${con} constraint` },
    { n: wf?.operations.length ?? '–', l: 'operation', ...(wf ? { sub: `${wf.workflows.length} workflow · ${wf.data.length} data · ${wf.rules.length} rule` } : {}) },
    { n: detail.model?.components.length ?? '–', l: 'component', hot: true, ...(detail.model ? { sub: `${detail.model.components.reduce((n, c) => n + c.responsibilities.length, 0)} responsibility` } : {}) },
    { n: detail.model?.relationships.length ?? '–', l: 'dependency' },
  ];

  return (
    <div className="grid gap-5">
      <section className={cx(PANEL, 'grid gap-7 px-5 py-7 sm:px-9 sm:py-9')}>
        <div className={PANEL_GRID} />
        <div className="relative">
          <Tag dark>{caseName} · run {run}</Tag>
          <h1 className={cx(DISPLAY, 'my-3 text-hero text-white')}>{input?.title ?? caseName}</h1>
          {input?.context && <p className="clamp-3 max-w-[72ch] text-body text-relay-ink-2">{input.context}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <StateBadge state={detail.state} />
            {detail.model && <HeroTag>Revision {detail.model.revision}</HeroTag>}
            {detail.model && <HeroTag>Vòng lặp: {STOP_LABEL[detail.model.stopped] ?? detail.model.stopped}</HeroTag>}
            {detail.reviews.length > 0 && <HeroTag>Review: {detail.reviews.at(-1)!.decision}</HeroTag>}
          </div>
        </div>
        <div className="relative grid grid-cols-2 gap-3 lg:flex lg:items-stretch lg:gap-0">
          {flow.map((f, i) => (
            <div key={f.l} className="contents">
              {i > 0 && (
                <span aria-hidden className="relative hidden h-[5px] w-10 flex-none self-center bg-relay-ink lg:block xl:w-14">
                  <span className="absolute -top-3 left-1/2 size-3 -translate-x-1/2 rounded-full bg-lamp-red ring-2 ring-relay" />
                </span>
              )}
              {/* The component plate, the run's main output, takes step 3's phase hue; yellow stays the waiting signal. */}
              <div className={cx('grid min-w-0 content-start gap-1 rounded border-2 border-enamel px-4 py-3.5 shadow-[0_0_0_3px_var(--color-relay)] lg:flex-1', f.hot ? cx(PH.modelling, 'bg-(--ph) text-(--ph-on)') : 'bg-enamel-plate text-enamel')}>
                <b className="font-display text-figure font-bold leading-none tabular-nums">{f.n}</b>
                <span className="font-display text-meta font-bold uppercase tracking-[0.14em]">{f.l}</span>
                {f.sub && <span className={cx('text-meta leading-snug', f.hot ? 'text-(--ph-on)' : 'text-enamel-2')}>{f.sub}</span>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Stat label="Câu hỏi cho BA" value={questions} sub={`${detail.issues.length} issue · ${answered} đã trả lời`} lamp={answered < questions ? 'yellow' : 'green'} lampLabel={answered < questions ? 'Còn câu chưa trả lời' : 'Đã trả lời đủ'} />
        <Stat label="Coverage" value={cov ? `${cov.mapped}/${cov.targets}` : '–'} sub={cov ? `${cov.covered} covered · ${cov.partial} partial · ${cov.systemWide} system-wide` : undefined} {...(cov ? { lamp: cov.mapped === cov.targets ? 'green' as const : 'yellow' as const, lampLabel: cov.mapped === cov.targets ? 'Đã map đủ' : 'Chưa map đủ' } : {})} />
        <Stat label="LLM calls" value={total.calls} sub={`${fmtNum(total.tokens)} token`} />
        <Stat label="Thời gian LLM" value={fmtMs(total.ms)} sub={`${rows.length} lượt bước`} />
        <Stat className="col-span-2 lg:col-span-1" label="Issue còn mở" value={open ?? '–'} sub={detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : undefined} {...(open === undefined ? {} : { lamp: open ? 'red' as const : 'green' as const, lampLabel: open ? 'Còn issue mở' : 'Không còn issue mở' })} />
      </div>

      <LoopTrack />

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Thời gian từng bước" sub="Mỗi thanh là một lượt chạy trong summary.json; bấm để mở output của bước.">
          <div className="grid gap-0.5">
            {rows.map((r, i) => {
              const [key, revPart] = r.step.split('@rev');
              const meta = stepMeta(key!);
              return (
                <button key={i} onClick={() => go(key!, revPart === undefined ? undefined : Number(revPart))}
                  className={cx('grid grid-cols-[150px_minmax(0,1fr)_60px] items-center gap-3 rounded px-2 py-1.5 text-left hover:bg-plate-2 sm:grid-cols-[210px_minmax(0,1fr)_70px]', meta && PH[meta.phase])}>
                  <span className="truncate font-display text-body font-semibold uppercase tracking-[0.06em]">
                    <b className="mr-2 inline-grid size-6 place-items-center rounded-full bg-(--ph) font-mono text-meta text-(--ph-on)">{meta?.n}</b>
                    {meta?.short}{revPart !== undefined && <em className="ml-1.5 font-mono text-meta normal-case not-italic tracking-normal text-muted">rev {revPart}</em>}
                  </span>
                  <span className="h-2 overflow-hidden bg-line-2"><i className={cx('block h-full', r.ok ? 'bg-(--ph)' : 'bg-lamp-red')} style={{ width: `${Math.max(2, (r.ms / maxMs) * 100)}%` }} /></span>
                  <span className="text-right font-mono text-meta text-ink-2">{fmtMs(r.ms)}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {detail.hasSvg && (
          <Card title="Component diagram" right={<Button onClick={() => go('8-render')}>Mở diagram →</Button>}>
            <DiagramViewer compact tall />
          </Card>
        )}
      </div>

      <Card title="Các bước của pipeline" sub="Report Figure 4.3. Bấm một bước để xem output thật của nó trong run này.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {STEPS.map((s) => <StepTile key={s.key} step={s} />)}
        </div>
      </Card>
    </div>
  );
}

const HeroTag = ({ children }: { children: ReactNode }) => (
  <span className="rounded-full border border-relay-line bg-socket px-3 py-1 font-display text-meta font-bold uppercase tracking-[0.12em]">{children}</span>
);

/** A step disc in its phase colour, the rail's station mark. */
const Disc = ({ n, className = 'size-6 font-mono text-meta' }: { n: number; className?: string }) => (
  <b className={cx('inline-grid flex-none place-items-center rounded-full bg-(--ph) text-(--ph-on)', className)}>{n}</b>
);

/** Figures from a summary line, display type; text-only parts follow as a plain line. */
function Figures({ summary, size = 'text-metric' }: { summary: string; size?: string }) {
  const parts = summaryParts(summary);
  return (
    <span className="flex flex-wrap gap-x-3.5 gap-y-1.5">
      {parts.map((p, i) => p.n === null ? <span key={i} className="self-end text-meta text-muted">{p.l}</span> : (
        <span key={i} className="grid">
          <b className={cx('font-display font-bold leading-none tabular-nums text-ink', size)}>{p.n}</b>
          <span className="font-display text-meta font-bold uppercase tracking-[0.06em] text-muted">{p.l}</span>
        </span>
      ))}
    </span>
  );
}

/** The 7 -> 5-6 loop as a line of stations: one station per revision (steps 5 and 6 on it), and
 *  step 7's patch on the connector to the next revision. */
function LoopTrack() {
  const { detail, go } = useRun();
  const revs = revisionsOf(detail, '5-interactions');
  if (revs.length === 0) return null;

  return (
    <Card title="Vòng lặp 7 → 5–6" sub="Mỗi lượt bước 7 sửa model theo issue của bước 5–6, rồi bước 5–6 kiểm lại revision mới.">
      <div className={cx('flex flex-col gap-3 lg:flex-row lg:items-stretch lg:gap-0', PH.refine)}>
        {revs.map((rev, i) => {
          const r5 = rowOf(detail, '5-interactions', rev);
          const r6 = rowOf(detail, '6-characteristics', rev);
          const r7 = rowOf(detail, '7-restructure', rev);
          const ok = [r5, r6].every((r) => r === undefined || r.ok);
          return (
            <div key={rev} className="contents">
              <section className="grid min-w-0 flex-1 content-start overflow-hidden rounded-lg border-2 border-ink bg-plate">
                <header className="flex items-center justify-between gap-2 bg-enamel px-3.5 py-2">
                  <span className="font-display text-subheading font-bold uppercase tracking-[0.1em] text-white">Rev {rev}</span>
                  <Lamp color={ok ? 'green' : 'red'} label={ok ? STATUS_TEXT.done : STATUS_TEXT.failed} className="size-3.5" />
                </header>
                <LoopStep n={5} name="Interactions" row={r5} onClick={() => go('5-interactions', rev)} />
                <LoopStep n={6} name="Characteristics" row={r6} onClick={() => go('6-characteristics', rev)} />
              </section>
              {r7 ? <Connector row={r7} onClick={() => go('7-restructure', rev)} /> : i === revs.length - 1 && (
                <div className="grid place-content-center gap-1 rounded-lg border-2 border-dashed border-line px-4 py-3 text-center lg:ml-3 lg:w-28 lg:flex-none">
                  <span className="font-display text-meta font-bold uppercase tracking-[0.12em] text-muted">dừng</span>
                  <span className="text-body text-ink-2">{STOP_LABEL[detail.model?.stopped ?? ''] ?? '–'}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function LoopStep({ n, name, row, onClick }: { n: number; name: string; row: Row | undefined; onClick: () => void }) {
  return (
    <button onClick={onClick} className="grid gap-2 border-t border-line-2 px-3.5 py-3 text-left first-of-type:border-t-0 hover:bg-plate-2">
      <span className="flex items-center gap-2 font-display text-body font-bold uppercase tracking-[0.06em]"><Disc n={n} />{name}</span>
      {row ? <Figures summary={row.summary} /> : <span className="text-muted">–</span>}
    </button>
  );
}

function Connector({ row, onClick }: { row: Row; onClick: () => void }) {
  const parts = summaryParts(row.summary);
  const lead = parts.find((p) => p.n !== null);
  const rest = parts.filter((p) => p !== lead);
  return (
    <button onClick={onClick} className="group grid content-center gap-1.5 rounded-lg px-3 py-2 text-left hover:bg-plate-2 lg:w-40 lg:flex-none lg:justify-items-center lg:text-center">
      <span className="flex items-center gap-2 font-display text-body font-bold uppercase tracking-[0.06em]"><Disc n={7} />Restructure</span>
      {lead && (
        <span className="grid lg:justify-items-center">
          <b className="font-display text-figure font-bold leading-none tabular-nums">{lead.n}</b>
          <span className="font-display text-meta font-bold uppercase tracking-[0.1em] text-muted">{lead.l}</span>
        </span>
      )}
      <span aria-hidden className="relative my-1 hidden h-[5px] w-full bg-ink lg:block">
        <span className="absolute -right-1 top-1/2 -translate-y-1/2 border-y-[8px] border-l-[11px] border-y-transparent border-l-ink" />
      </span>
      <span className="text-meta leading-snug text-ink-2">{rest.map((p) => (p.n === null ? p.l : `${p.n} ${p.l}`)).join(' · ')}</span>
    </button>
  );
}

function StepTile({ step }: { step: StepMeta }) {
  const { detail, go } = useRun();
  const status = statusOf(detail, step.key);
  const revs = step.loop ? revisionsOf(detail, step.key) : [];
  const rows = step.loop ? revs.map((r) => rowOf(detail, step.key, r)).filter((r): r is Row => r !== undefined) : [rowOf(detail, step.key)].filter((r): r is Row => r !== undefined);
  const last = rows.at(-1);
  const ms = rows.reduce((n, r) => n + r.ms, 0);
  const review = detail.reviews.filter((r) => r.revision === detail.package?.revision).at(-1);
  const summary = step.key === '9-review'
    ? (review ? `${review.decision} · rev ${review.revision}` : status === 'waiting' ? `chờ quyết định · rev ${detail.package?.revision}` : '–')
    : last?.summary.replace(/->\s*/g, '→ ') ?? '–';

  return (
    <button onClick={() => go(step.key, step.loop ? revs[0] : undefined)}
      className={cx('relative grid content-start gap-2 overflow-hidden rounded-md border border-line bg-plate px-3.5 pb-3.5 pt-4 text-left transition duration-200 ease-signal hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(22,32,26,0.28)]', PH[step.phase])}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-(--ph)" />
      <span className="flex items-center justify-between gap-2">
        <Disc n={step.n} className="size-9 font-display text-subheading" />
        <Lamp color={STATUS_LAMP[status]} label={STATUS_TEXT[status]} blink={status === 'running'} className="size-3.5" />
      </span>
      <span className={cx(DISPLAY, 'text-subheading')}>{step.title}</span>
      <span className="text-body leading-snug text-ink-2">
        {step.loop && last && <span className="mr-1.5 font-mono text-meta text-muted">rev {revs.at(-1)}</span>}
        {summary}
      </span>
      {ms > 0 && <span className="font-mono text-meta text-muted">{fmtMs(ms)}{rows.length > 1 ? ` · tổng ${rows.length} lượt` : ''}</span>}
    </button>
  );
}
