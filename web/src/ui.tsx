import { useState, type ButtonHTMLAttributes, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import type { Finding, RunState, Source } from './api';
import { useRun } from './context';

// Shared pieces, styled with Tailwind utilities only. The palette tokens (tile, plate, ink, relay,
// enamel, lamp-*, ok/warn/bad/info) come from styles.css.

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export const DISPLAY = 'font-display font-bold uppercase leading-[1.02] tracking-[0.01em]';
/** Text fields (BA answers, review comment, search): an ink-2 boundary clears 3:1 on the plate in both themes. */
export const INPUT = 'w-full rounded-md border-2 border-ink-2 bg-plate px-3 py-2.5 text-body text-ink placeholder:text-muted focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-lamp-yellow/45';

// ------------------------------------------------------------------ tones

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral' | 'ink' | 'must';
/** The tone of a domain value, e.g. tone('basis', 'inferred') = 'warn'. */
export function tone(kind: 'basis' | 'status' | 'kind' | 'scenario' | 'source' | 'change' | 'quality' | 'priority' | 'concern', value: string): Tone {
  switch (kind) {
    case 'basis': return value === 'explicit' ? 'ok' : value === 'inferred' ? 'warn' : 'bad';
    case 'status': return ({ covered: 'ok', partial: 'warn', not_covered: 'bad', system_wide: 'info', accept: 'ok', reject: 'bad' } as Record<string, Tone>)[value] ?? 'bad';
    case 'kind': return ({ business_gap: 'warn', conflict: 'bad', design_alternative: 'info' } as Record<string, Tone>)[value] ?? 'neutral';
    case 'scenario': return value === 'normal' ? 'info' : value === 'exception' ? 'bad' : 'neutral';
    case 'source': return ({ concern: 'bad', scenario: 'info', proposal: 'ink', mapping: 'warn' } as Record<string, Tone>)[value] ?? 'neutral';
    case 'change':
      if (value.startsWith('add_')) return 'ok';
      if (value.startsWith('move_') || value.startsWith('merge_')) return 'info';
      if (value.startsWith('remove_') || value.startsWith('drop_')) return 'bad';
      return value === 'decline' || value === 'ask_ba' ? 'warn' : 'neutral';
    case 'quality':
      if (['security', 'privacy'].includes(value)) return 'bad';
      if (['performance', 'scalability'].includes(value)) return 'warn';
      if (['modifiability', 'interoperability'].includes(value)) return 'info';
      if (['availability', 'reliability', 'data_integrity'].includes(value)) return 'ok';
      return 'neutral';
    case 'priority': return value === 'must' ? 'must' : value === 'should' ? 'warn' : 'neutral';
    case 'concern': return 'bad';
  }
}

// ------------------------------------------------------------------ lamps, buttons, badges

export type LampColor = 'green' | 'yellow' | 'red' | 'white' | 'off';
const LAMP: Record<LampColor, string> = {
  green: 'bg-lamp-green shadow-[0_0_10px_var(--color-lamp-green)]',
  yellow: 'bg-lamp-yellow shadow-[0_0_10px_var(--color-lamp-yellow)]',
  red: 'bg-lamp-red shadow-[0_0_10px_var(--color-lamp-red)]',
  white: 'bg-lamp-white shadow-[0_0_8px_var(--color-lamp-white)]',
  off: 'bg-socket ring-2 ring-inset ring-enamel-rim',
};
/** A signal lamp. Decorative by default; pass `label` when the lamp is the only mark of a state,
 *  so the state also reaches screen readers (colour alone never carries it). */
export const Lamp = ({ color, className = 'size-3', blink, label: l }: { color: LampColor; className?: string; blink?: boolean; label?: string }) => (
  <span {...(l ? { role: 'img', 'aria-label': l, title: l } : { 'aria-hidden': true })} className={cx('inline-block flex-none rounded-full', LAMP[color], className, blink && 'animate-blink')} />
);
export const toneLamp = (t: Tone): LampColor => (t === 'ok' ? 'green' : t === 'warn' ? 'yellow' : t === 'bad' ? 'red' : 'off');

type Variant = 'primary' | 'signal' | 'ghost' | 'ghost-dark' | 'accept' | 'reject';
const VARIANT: Record<Variant, string> = {
  primary: 'border-enamel bg-enamel text-relay-ink hover:enabled:bg-relay-2',
  signal: 'border-lamp-yellow bg-lamp-yellow text-enamel hover:enabled:brightness-105',
  ghost: 'border-ink text-ink hover:enabled:bg-ink hover:enabled:text-plate',
  'ghost-dark': 'border-relay-line text-relay-ink hover:enabled:bg-relay-2 hover:enabled:text-white',
  accept: 'border-lamp-green bg-lamp-green text-enamel',
  reject: 'border-lamp-red bg-lamp-red text-white',
};
const VARIANT_LAMP: Partial<Record<Variant, LampColor>> = { primary: 'white', accept: 'off', reject: 'white' };

export function Button({ variant = 'ghost', size = 'md', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex items-center gap-2 whitespace-nowrap rounded-full border-2 font-display font-bold uppercase leading-[1.25] tracking-[0.12em] no-underline transition-colors',
        size === 'sm' ? 'px-2.5 py-0.5 text-meta' : 'px-4 py-2 text-meta',
        VARIANT[variant],
        className,
      )}
    >
      {VARIANT_LAMP[variant] && <Lamp color={variant === 'signal' ? 'off' : VARIANT_LAMP[variant]!} className="size-2.5" />}
      {variant === 'signal' && <span aria-hidden className="size-2.5 rounded-full bg-enamel" />}
      {children}
    </button>
  );
}

export const linkButton = (dark = false) =>
  cx('inline-flex items-center gap-2 whitespace-nowrap rounded-full border-2 px-4 py-2 font-display text-meta font-bold uppercase leading-[1.25] tracking-[0.12em] no-underline transition-colors',
    dark ? VARIANT['ghost-dark'] : VARIANT.ghost);

const STATE: Record<RunState, { text: string; lamp: LampColor }> = {
  running: { text: 'Đang chạy', lamp: 'yellow' },
  awaiting_answers: { text: 'Chờ BA trả lời', lamp: 'yellow' },
  done: { text: 'Hoàn tất', lamp: 'green' },
  failed: { text: 'Lỗi', lamp: 'red' },
  interrupted: { text: 'Bị dừng', lamp: 'red' },
};

export function StateBadge({ state }: { state: RunState }) {
  const s = STATE[state];
  return (
    <span className="inline-flex flex-none items-center gap-2 whitespace-nowrap rounded-full bg-socket py-1 pl-1.5 pr-3 font-display text-meta font-bold uppercase tracking-[0.12em] text-relay-ink">
      <Lamp color={s.lamp} blink={state === 'running'} className="size-3" />
      {s.text}
    </span>
  );
}

export const Spinner = () => <span aria-hidden className="inline-block size-3 flex-none animate-spin rounded-full border-2 border-current border-r-transparent" />;

/** A requirement id; hovering or focusing shows its text from the step 0 snapshot. The tooltip is
 *  out of layout (display: none) until shown, so it never widens the page, and it opens towards
 *  the side of the viewport with more room. */
export function Req({ id, index }: { id: string; index?: number | null }) {
  const { requirement } = useRun();
  const [right, setRight] = useState(false);
  const r = requirement(id);
  const hasIndex = index !== undefined && index !== null;
  const text = r ? (hasIndex ? `AC${index + 1}: ${r.acceptance_criteria[index] ?? ''}` : r.text) : 'Không có trong input';
  const place = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => setRight(e.currentTarget.getBoundingClientRect().left > window.innerWidth / 2);
  return (
    <span tabIndex={0} onMouseEnter={place} onFocus={place} className="group relative inline-flex min-h-6 cursor-help items-center whitespace-nowrap rounded bg-enamel px-1.5 font-mono text-meta font-bold text-lamp-white">
      {id}{hasIndex ? `·AC${index + 1}` : ''}
      <span role="tooltip" className={cx('pointer-events-none absolute top-[calc(100%+6px)] z-40 hidden w-max max-w-[min(380px,calc(100vw-32px))] animate-enter whitespace-normal rounded-md border border-relay-line bg-relay px-3 py-2.5 font-sans text-body font-normal leading-normal text-relay-ink shadow-[0_18px_40px_rgba(22,32,26,0.28)] group-hover:block group-focus:block', right ? 'right-0' : 'left-0')}>
        <b className="font-mono text-lamp-white">{id}</b> {r?.title ? `— ${r.title}` : ''}<br />{text}
      </span>
    </span>
  );
}

export function Reqs({ ids, sources, max = 8 }: { ids?: string[]; sources?: Source[]; max?: number }) {
  const [all, setAll] = useState(false);
  const items = sources ? sources.map((s) => ({ id: s.requirementId, index: s.criterionIndex })) : (ids ?? []).map((id) => ({ id, index: null }));
  if (items.length === 0) return <span className="text-muted">–</span>;
  const shown = all ? items : items.slice(0, max);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {shown.map((s, i) => <Req key={`${s.id}-${s.index}-${i}`} id={s.id} index={s.index} />)}
      {items.length > max && (
        <button onClick={() => setAll(!all)} className="px-1 font-display text-meta font-bold uppercase tracking-[0.08em] text-info">{all ? 'thu gọn' : `+${items.length - max}`}</button>
      )}
    </span>
  );
}

export type ChipKind = 'id' | 'op' | 'comp' | 'data' | 'data-w' | 'issue' | 'change' | 'rule' | 'rel' | 'resp';
const CHIP: Record<ChipKind, string> = {
  id: 'border border-line bg-plate-2 text-ink-2 font-mono font-medium',
  op: 'border border-line bg-plate-2 text-ink-2 font-mono font-medium',
  rule: 'border border-line bg-plate-2 text-warn font-mono font-medium',
  rel: 'border border-line bg-plate-2 text-ink-2 font-mono font-medium',
  resp: 'border border-line bg-plate-2 text-ink-2 font-mono font-medium',
  comp: 'border-2 border-ink bg-plate text-ink font-display font-bold uppercase tracking-[0.06em] text-meta',
  data: 'bg-info-soft text-info font-mono font-medium',
  'data-w': 'bg-warn-soft text-warn font-mono font-medium',
  issue: 'bg-enamel text-lamp-white font-mono font-medium',
  change: 'bg-enamel text-lamp-white font-mono font-medium',
};

/** Id chips (operations, data, components) with an optional name lookup. A named chip shows the
 *  whole name and wraps inside itself; a pure-id chip stays on one line. */
export function Ids({ ids, names, kind = 'id' }: { ids: string[]; names?: Map<string, string>; kind?: ChipKind }) {
  if (ids.length === 0) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {ids.map((id) => (
        <span key={id} className={cx('inline-flex max-w-full items-baseline gap-1 rounded px-1.5 py-0.5 text-meta leading-5', names?.get(id) ? 'whitespace-normal' : 'whitespace-nowrap', CHIP[kind])}>
          {names?.get(id) ? <><b className="whitespace-nowrap">{id}</b> <span className="min-w-0">{names.get(id)}</span></> : id}
        </span>
      ))}
    </span>
  );
}

/** A figure plate. `lamp` only when the figure carries a state (waiting, complete, open issues). */
export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center justify-center gap-2.5 rounded-lg border-2 border-dashed border-line bg-plate p-8 text-center text-muted">{children}</div>
);
export const Loading = () => <Empty><Spinner /> Đang tải artefact…</Empty>;

export function FindingList({ findings }: { findings: Finding[] }) {
  const sev: Record<string, string> = { blocking: 'bg-bad-soft', warning: 'bg-warn-soft', info: 'bg-plate-2' };
  const tag: Record<string, string> = { blocking: 'bg-lamp-red text-white', warning: 'bg-lamp-yellow text-enamel', info: 'bg-enamel text-relay-ink' };
  return (
    <ul className="grid gap-1.5">
      {findings.map((f, i) => (
        <li key={i} className={cx('flex flex-wrap items-baseline gap-2 rounded-md px-3 py-2.5 text-body', sev[f.severity])}>
          <span className={cx('rounded-[3px] px-2 font-display text-meta font-bold uppercase tracking-widest', tag[f.severity])}>{f.severity}</span>
          <code className="font-mono text-meta">{f.ruleId}</code>
          {f.recordId && <code className="font-mono text-meta text-muted">{f.recordId}</code>}
          <span className="flex-[1_1_320px] text-ink-2">{f.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function JsonView({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <div className="overflow-hidden rounded-lg border-[3px] border-panel-rim">
      <div className="flex items-center justify-between bg-enamel px-2.5 py-1.5 font-mono text-meta text-lamp-yellow">
        <span>{(text.length / 1024).toFixed(1)} KB</span>
        <Button variant="ghost-dark" size="sm" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</Button>
      </div>
      <pre className="m-0 max-h-[70vh] overflow-auto bg-relay p-4 font-mono text-meta leading-relaxed text-relay-ink">{text}</pre>
    </div>
  );
}

const SEG: Record<string, string> = { ok: 'bg-lamp-green', warn: 'bg-lamp-yellow', bad: 'bg-lamp-red', info: 'bg-steel', muted: 'bg-line' };

/** Horizontal stacked bar with a legend: one segment per part. */
export function StackBar({ parts }: { parts: { label: string; value: number; t: 'ok' | 'warn' | 'bad' | 'info' | 'muted' }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className="mt-3 grid gap-2.5">
      <div className="flex h-[18px] gap-[3px] overflow-hidden rounded-[3px] border-2 border-ink bg-line-2">
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} title={`${p.label}: ${p.value}`} className={cx('block h-full', SEG[p.t])} style={{ width: `${(p.value / total) * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-4 font-display text-meta font-semibold uppercase tracking-[0.06em] text-ink-2">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <i className={cx('inline-block size-3 rounded-full', SEG[p.t])} />{p.label} <b className="text-ink tabular-nums">{p.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}
