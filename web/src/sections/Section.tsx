import { useState, type ReactNode } from 'react';
import { useFile, useRun } from '../context';
import { fmtMs, fmtNum, rowOf, stepMeta, type StepKey } from '../meta';
import { cx, DISPLAY, FindingList, JsonView, Loading, Spinner } from '../ui';

// One step of the pipeline as a section of the single page, in the reference's shape: a mono tag,
// a statement headline built from the run's own numbers, one short paragraph, a mono meta line
// (calls, tokens, time, findings) with a JSON switch, then the step's output.

export const WRAP = 'mx-auto w-full max-w-[1180px] px-4 sm:px-8';

export function Section({ step, rev, title, lead, dark, rawPath, children, id }: {
  step: StepKey;
  rev?: number;
  title: ReactNode;
  lead?: ReactNode;
  dark?: boolean;
  rawPath?: string | null;
  children: ReactNode;
  id?: string;
}) {
  const { detail } = useRun();
  const meta = stepMeta(step)!;
  const [raw, setRaw] = useState(false);
  const row = rowOf(detail, step, meta.loop ? rev : undefined);
  const dir = meta.loop && rev !== undefined ? `${step}/rev-${rev}` : step;
  const path = rawPath === undefined ? `${dir}/output.json` : rawPath;
  const findings = detail.findings.filter((g) => g.step === dir || g.step.startsWith(`${dir}/`)).flatMap((g) => g.findings);
  const running = detail.state === 'running' && !row && !meta.loop;

  return (
    <section id={id ?? step} className="scroll-mt-20">
      <Tag dark={dark}>/{step}{meta.loop && rev !== undefined ? ` · rev ${rev}` : ''} · report {meta.report}</Tag>
      <h2 className={cx(DISPLAY, 'mt-4 max-w-[22ch] text-title', dark ? 'text-white' : 'text-ink')}>{title}</h2>
      <p className={cx('mt-4 max-w-[62ch] text-lead', dark ? 'text-relay-ink-2' : 'text-ink-2')}>{lead ?? meta.what}</p>

      <div className={cx('mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-y py-2.5 font-mono text-meta', dark ? 'border-relay-line text-relay-ink-2' : 'border-line text-muted')}>
        {row ? (
          <>
            <span>{meta.llm ? `${row.calls} LLM call` : 'chỉ code'}</span>
            {meta.llm && <span>{fmtNum(row.prompt + row.completion)} token</span>}
            {meta.llm && <span>{fmtMs(row.ms)}</span>}
            <span className={findings.some((f) => f.severity === 'blocking') ? 'text-bad' : findings.some((f) => f.severity === 'warning') ? 'text-warn' : ''}>
              {findings.length} finding
            </span>
          </>
        ) : running ? <span className="inline-flex items-center gap-2"><Spinner /> đang chạy…</span> : <span>{meta.llm ? 'LLM + code' : 'chỉ code'}</span>}
        {path && (
          <button onClick={() => setRaw(!raw)} aria-pressed={raw}
            className={cx('ml-auto rounded-[3px] border px-2 py-0.5 font-display font-bold uppercase tracking-[0.12em]', raw ? 'border-lamp-yellow bg-lamp-yellow text-enamel' : dark ? 'border-relay-line text-relay-ink hover:border-relay-ink' : 'border-ink text-ink hover:bg-ink hover:text-plate')}>
            {raw ? 'Đóng JSON' : 'JSON'}
          </button>
        )}
      </div>

      <div className="mt-8">{raw && path ? <RawFile path={path} /> : children}</div>

      {findings.length > 0 && (
        <details className="mt-6">
          <summary className={cx('cursor-pointer font-display text-meta font-bold uppercase tracking-[0.12em]', dark ? 'text-relay-ink' : 'text-ink')}>
            {findings.length} finding của bước
          </summary>
          <div className="mt-3"><FindingList findings={findings} /></div>
        </details>
      )}
    </section>
  );
}

/** Mono tag on enamel, the reference's `/ba-ticket` label. */
export const Tag = ({ children, dark }: { children: ReactNode; dark?: boolean }) => (
  <span className={cx('inline-block rounded-[3px] px-2.5 py-1 font-mono text-meta', dark ? 'bg-plate-2 text-enamel' : 'bg-enamel text-lamp-yellow')}>{children}</span>
);

function RawFile({ path }: { path: string }) {
  const value = useFile<unknown>(path);
  if (value === undefined) return <Loading />;
  return value === null ? <p className="text-muted">Bước này chưa ghi <code>{path}</code>.</p> : (
    <div className="grid gap-2">
      <code className="font-mono text-meta text-muted">{path}</code>
      <JsonView value={value} />
    </div>
  );
}

/** The reference's definition list: a heavy rule, then rows of term | explanation on thin rules. */
export function Rows({ heading, dark, children }: { heading?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <div className={cx('border-t-2', dark ? 'border-relay-ink' : 'border-ink')}>
      {heading && <h3 className={cx(DISPLAY, 'pt-5 text-subheading tracking-[0.04em]', dark ? 'text-white' : 'text-ink')}>{heading}</h3>}
      {children}
    </div>
  );
}

export function Row({ term, sub, dark, children }: { term: ReactNode; sub?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <div className={cx('grid gap-2 border-b py-5 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] md:gap-10', dark ? 'border-relay-line' : 'border-line')}>
      <div className="min-w-0">
        <h4 className={cx(DISPLAY, 'text-subheading', dark ? 'text-white' : 'text-ink')}>{term}</h4>
        {sub && <div className={cx('mt-1.5 text-meta', dark ? 'text-relay-ink-2' : 'text-muted')}>{sub}</div>}
      </div>
      <div className={cx('min-w-0 text-body', dark ? 'text-relay-ink' : 'text-ink-2')}>{children}</div>
    </div>
  );
}

/** First `n` items of a list and a switch for the rest. */
export function useMore<T>(items: T[], n: number): { shown: T[]; more: ReactNode } {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, n);
  const more = items.length > n ? (
    <button onClick={() => setAll(!all)} className="mt-4 font-display text-meta font-bold uppercase tracking-[0.12em] underline decoration-2 underline-offset-4">
      {all ? 'Thu gọn' : `Xem thêm ${items.length - n}`}
    </button>
  ) : null;
  return { shown, more };
}

/** A plain light plate with an enamel border, the reference's CONTRACT / SPEC card. */
export const PLATE = 'rounded-md border-2 border-enamel bg-enamel-plate text-enamel shadow-[0_10px_24px_rgba(22,32,26,0.14)]';
