import { useState, type ReactNode } from 'react';
import { useFile, useRun } from '../context';
import { fmtMs, fmtNum, revisionsOf, rowOf, stepMeta, type StepKey } from '../meta';
import { Card, cx, DISPLAY, FindingList, JsonView, LABEL, Loading, PANEL, PANEL_GRID, PANEL_LIGHT, PH, Tag } from '../ui';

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
  // The loop steps (5–7) sit on a light plate; the other steps keep the dark relay panel.
  const light = meta.loop;

  return (
    <div className={cx('grid gap-5', PH[meta.phase])}>
      <header className={cx(light ? PANEL_LIGHT : PANEL, 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-6 px-7 py-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]')}>
        {!light && <div className={PANEL_GRID} />}
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-(--ph)" />
        <div className={cx('relative grid size-16 place-items-center rounded-full border-[5px] bg-(--ph) font-display text-4xl font-bold text-white lg:size-[84px] lg:text-[46px]',
          light ? 'border-plate-2 shadow-[0_0_0_3px_var(--color-ink)]' : 'border-socket shadow-[0_0_0_3px_var(--color-relay),0_0_26px_var(--ph)]')}>
          {meta.n}
        </div>
        <div className="relative min-w-0">
          <Tag dark={!light}>bước {meta.n} · report {meta.report} · {meta.llm ? 'LLM + code' : 'chỉ code, không LLM'}</Tag>
          <h2 className={cx(DISPLAY, 'mb-2 mt-2.5 text-[clamp(36px,4vw,58px)]', light ? 'text-ink' : 'text-white')}>{meta.title}</h2>
          <p className={cx('max-w-[88ch] text-[15.5px]', light ? 'text-ink-2' : 'text-relay-ink-2')}>{meta.what}</p>
        </div>
        {path && (
          <div role="group" aria-label="Chế độ xem" className={cx('relative col-span-full inline-flex justify-self-start rounded-full border p-[3px] lg:col-span-1', light ? 'border-line bg-plate-2' : 'border-relay-line bg-socket')}>
            {(['Trực quan', 'JSON'] as const).map((l, i) => {
              const on = raw === (i === 1);
              return (
                <button key={l} onClick={() => setRaw(i === 1)}
                  className={cx('rounded-full px-4 py-1.5 font-display text-[13px] font-bold uppercase tracking-[0.12em]',
                    on ? (light ? 'bg-ink text-plate' : 'bg-lamp-white text-[#16201a]') : (light ? 'text-ink-2' : 'text-relay-ink-2'))}>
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
            <button key={r} onClick={() => go(step, r)}
              className={cx('rounded border-2 px-3 py-0.5 font-mono text-[12.5px] font-bold', r === rev ? 'border-ph-refine bg-ph-refine text-white' : 'border-ink bg-plate text-ink')}>
              rev {r}
            </button>
          ))}
          <span className="ml-auto text-[13px] text-muted">mỗi lượt bước 7 tạo một revision mới; bước 5–6 kiểm lại trên revision đó</span>
        </div>
      )}

      {row && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-[2.2fr_repeat(4,minmax(0,1fr))]">
          <Metric label="Kết quả" value={row.summary} wide />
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

function Metric({ label, value, sub, className, wide }: { label: string; value: string; sub?: string; className?: string; wide?: boolean }) {
  return (
    <div className={cx('grid min-w-0 gap-px rounded-md border border-line bg-plate px-4 py-3', wide && 'col-span-full xl:col-span-1')}>
      <span className={LABEL}>{label}</span>
      <span className={cx(wide ? 'text-base font-bold leading-snug' : 'font-display text-[30px] font-bold leading-tight tabular-nums', className)}>{value}</span>
      {sub && <span className="font-mono text-xs text-muted">{sub}</span>}
    </div>
  );
}

function RawFile({ path }: { path: string }) {
  const value = useFile<unknown>(path);
  if (value === undefined) return <Loading />;
  return (
    <Card title={<code className="font-mono text-lg normal-case">{path}</code>} sub="Artefact nguyên văn mà bước này ghi ra thư mục run.">
      {value === null ? <p className="text-muted">Bước này chưa ghi file này.</p> : <JsonView value={value} />}
    </Card>
  );
}
