import { useState, type ReactNode } from 'react';
import { useFile, useRun } from '../context';
import { fmtMs, fmtNum, revisionsOf, rowOf, stepMeta, summaryParts, type StepKey } from '../meta';
import { Card, cx, DISPLAY, FindingList, JsonView, LABEL, Loading, PANEL, PANEL_GRID, PH, Tag } from '../ui';

// Frame of every step page: what the step does (report section), its numbers from summary.json,
// a revision switch for loop steps, the step's own view or its raw output.json, and its findings.

export function StepPage({ step, rev, children, rawPath }: { step: StepKey; rev?: number; children: ReactNode; rawPath?: string | null }) {
  const { detail, go } = useRun();
  const meta = stepMeta(step)!;
  const [raw, setRaw] = useState(false);
  const row = rowOf(detail, step, meta.loop ? rev : undefined);
  const revs = meta.loop ? revisionsOf(detail, step) : [];
  const dir = meta.loop && rev !== undefined ? `${step}/rev-${rev}` : step;
  const path = rawPath === undefined ? `${dir}/output.json` : rawPath;
  const findings = detail.findings.filter((g) => g.step === dir || g.step.startsWith(`${dir}/`)).flatMap((g) => g.findings);
  const blocking = findings.filter((f) => f.severity === 'blocking').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;

  return (
    <div className={cx('grid gap-5', PH[meta.phase])}>
      <header className={cx(PANEL, 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 px-4 py-5 sm:gap-6 sm:px-7 sm:py-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]')}>
        <div className={PANEL_GRID} />
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-(--ph)" />
        <div className="relative grid size-12 place-items-center self-start rounded-full border-4 border-socket bg-(--ph) font-display text-heading font-bold text-(--ph-on) shadow-[0_0_0_3px_var(--color-relay)] sm:size-16 sm:self-center sm:border-[5px] sm:text-metric lg:size-[84px] lg:text-figure">
          {meta.n}
        </div>
        <div className="relative min-w-0">
          <Tag dark>bước {meta.n} · report {meta.report} · {meta.llm ? 'LLM + code' : 'chỉ code, không LLM'}</Tag>
          <h1 className={cx(DISPLAY, 'mb-2 mt-2.5 break-words text-title text-white')}>{meta.title}</h1>
          <p className="max-w-[88ch] text-body text-relay-ink-2">{meta.what}</p>
        </div>
        {path && (
          <div role="group" aria-label="Chế độ xem" className="relative col-span-full inline-flex justify-self-start rounded-full border border-relay-line bg-socket p-[3px] lg:col-span-1">
            {(['Trực quan', 'JSON'] as const).map((l, i) => {
              const on = raw === (i === 1);
              return (
                <button key={l} onClick={() => setRaw(i === 1)} aria-pressed={on}
                  className={cx('rounded-full px-4 py-1.5 font-display text-meta font-bold uppercase tracking-[0.12em]', on ? 'bg-lamp-white text-enamel' : 'text-relay-ink-2')}>
                  {l}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {revs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border-2 border-ink bg-plate px-3.5 py-2.5">
          <span className={cx(LABEL, 'mr-1 text-ink')}>Revision model</span>
          {revs.map((r) => (
            <button key={r} onClick={() => go(step, r)} aria-pressed={r === rev}
              className={cx('rounded border-2 px-3 py-0.5 font-mono text-meta font-bold', r === rev ? 'border-(--ph) bg-(--ph) text-(--ph-on)' : 'border-ink bg-plate text-ink')}>
              rev {r}
            </button>
          ))}
          <span className="ml-auto text-meta text-muted">mỗi lượt bước 7 tạo một revision mới; bước 5–6 kiểm lại trên revision đó</span>
        </div>
      )}

      {row && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-[minmax(0,3fr)_repeat(4,minmax(0,1fr))]">
          <Result summary={row.summary} />
          <Metric label="LLM call" value={String(row.calls)} />
          <Metric label="Token" value={fmtNum(row.prompt + row.completion)} sub={`${fmtNum(row.prompt)} in · ${fmtNum(row.completion)} out`} />
          <Metric label="Thời gian" value={fmtMs(row.ms)} />
          <Metric label="Findings" value={String(findings.length)} sub={findings.length ? `${blocking} blocking · ${warnings} warning` : 'không có'}
            className={blocking ? 'text-bad' : warnings ? 'text-warn' : 'text-ok'} />
        </div>
      )}

      {raw && path ? <RawFile path={path} /> : children}

      {findings.length > 0 && (
        <Card title="Findings của bước" sub="Rule ID dẫn về đúng một file rules.ts; finding ngữ nghĩa không bao giờ chặn pipeline.">
          <FindingList findings={findings} />
        </Card>
      )}
    </div>
  );
}

/** The step's output, split into its own counts, as the strip's lead figures. */
function Result({ summary }: { summary: string }) {
  const parts = summaryParts(summary);
  return (
    <div className="col-span-2 grid content-center gap-2 rounded-md border-2 border-(--ph) bg-plate px-5 py-3.5 lg:col-span-4 xl:col-span-1">
      <span className={cx(LABEL, 'text-ink')}>Kết quả</span>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        {parts.map((p, i) => p.n === null ? (
          <span key={i} className="self-center font-display text-subheading font-bold uppercase tracking-[0.06em] text-ink-2">{p.l}</span>
        ) : (
          <span key={i} className="grid">
            <b className="font-display text-figure font-bold leading-none tabular-nums text-ink">{p.n}</b>
            <span className="mt-1 font-display text-meta font-bold uppercase tracking-[0.1em] text-muted">{p.l}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Metric({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className="grid min-w-0 content-start gap-px rounded-md border border-line bg-plate px-4 py-3">
      <span className={LABEL}>{label}</span>
      <span className={cx('font-display text-metric font-bold leading-tight tabular-nums', className)}>{value}</span>
      {sub && <span className="font-mono text-meta text-muted">{sub}</span>}
    </div>
  );
}

function RawFile({ path }: { path: string }) {
  const value = useFile<unknown>(path);
  if (value === undefined) return <Loading />;
  return (
    <Card title={<code className="font-mono text-lead normal-case">{path}</code>} sub="Artefact nguyên văn mà bước này ghi ra thư mục run.">
      {value === null ? <p className="text-muted">Bước này chưa ghi file này.</p> : <JsonView value={value} />}
    </Card>
  );
}
