import { useRun } from './context';
import { PHASES, revisionsOf, rowOf, statusOf, STEPS, type Phase, type StepStatus } from './meta';
import { cx, PH, Spinner, STATUS_TEXT } from './ui';

// The pipeline as a signalled line, grouped like report Figure 4.3: each step is a station with a
// lamp (green done, yellow running or waiting, red failed, dark idle). The loop group has a passing
// loop drawn beside it. Loop steps list their revisions.

// Only a station that needs attention glows (same token form as the shared Lamp); done stays flat.
const NODE: Record<StepStatus, string> = {
  done: 'bg-lamp-green text-enamel',
  running: 'bg-lamp-yellow text-enamel shadow-[0_0_10px_var(--color-lamp-yellow)] animate-blink',
  waiting: 'bg-lamp-yellow text-enamel shadow-[0_0_10px_var(--color-lamp-yellow)]',
  failed: 'bg-lamp-red text-white shadow-[0_0_10px_var(--color-lamp-red)]',
  idle: 'bg-socket text-relay-ink-2',
};
const ICON: Record<StepStatus, string> = { done: '✓', failed: '!', running: '', waiting: '?', idle: '' };

export function Rail({ current, rev }: { current: string; rev?: number }) {
  const { detail, go } = useRun();
  const phases = Object.keys(PHASES) as Phase[];

  return (
    <nav aria-label="Các bước pipeline"
      className="flex gap-2 overflow-x-auto border-b-[3px] border-enamel bg-relay p-2.5 text-relay-ink md:sticky md:top-0 md:block md:h-screen lg:top-header lg:h-[calc(100vh-var(--spacing-header))] md:self-start md:overflow-y-auto md:border-b-0 md:border-r-[3px] md:px-3.5 md:pb-9 md:pt-[18px]">
      <button onClick={() => go('overview')} aria-current={current === 'overview' ? 'page' : undefined}
        className={cx('flex flex-none items-center gap-2.5 rounded-md border-2 px-3 py-2.5 text-left font-display text-meta font-bold uppercase tracking-[0.12em] text-white md:mb-1.5 md:w-full',
          current === 'overview' ? 'border-lamp-white bg-relay-2' : 'border-relay-line hover:border-lamp-white hover:bg-relay-2')}>
        <span aria-hidden className="text-body text-lamp-yellow">◎</span> Tổng quan run
      </button>
      {phases.map((phase) => (
        <div key={phase} className={cx('relative flex flex-none gap-1 md:block md:pb-0.5 md:pt-3.5', PH[phase])}>
          <p className="mb-2 ml-1 hidden rounded-[3px] bg-(--ph) px-2 py-0.5 font-display text-meta font-bold uppercase tracking-[0.14em] text-(--ph-on) md:inline-block">{PHASES[phase].label}</p>
          <span aria-hidden className="absolute bottom-[22px] left-[21px] top-[50px] hidden w-1 rounded-sm bg-enamel-track md:block" />
          {phase === 'refine' && (
            <span aria-hidden className="absolute bottom-[18px] right-1 top-[54px] hidden w-4 rounded-r-[14px] border-4 border-l-0 border-enamel-track md:block">
              <span className="absolute -right-2.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-(--ph) text-meta text-(--ph-on)">↺</span>
            </span>
          )}
          {STEPS.filter((s) => s.phase === phase).map((s) => {
            const status = statusOf(detail, s.key);
            const revs = s.loop ? revisionsOf(detail, s.key) : [];
            const row = s.loop ? undefined : rowOf(detail, s.key);
            const active = current === s.key;
            return (
              <div key={s.key} className="relative">
                <button onClick={() => go(s.key, s.loop ? (revs.includes(rev ?? -1) ? rev : revs[0]) : undefined)} aria-current={active ? 'page' : undefined}
                  className={cx('relative my-[3px] flex items-center gap-3 rounded-md px-2 py-[7px] text-left md:w-[calc(100%-22px)]',
                    active ? 'bg-relay-2 shadow-[inset_0_0_0_2px_var(--ph)]' : 'hover:bg-relay-2')}>
                  <span aria-hidden className={cx('relative z-[1] grid size-[30px] flex-none place-items-center rounded-full border-[3px] border-enamel-rim font-mono text-meta font-bold', NODE[status])}>
                    {status === 'running' ? <Spinner /> : ICON[status] || s.n}
                  </span>
                  <span className="sr-only">Bước {s.n}, {STATUS_TEXT[status]}:</span>
                  <span className="grid min-w-0">
                    <span className="font-display text-body font-bold uppercase leading-[1.1] tracking-[0.06em] text-white">{s.short}</span>
                    <span className="mt-0.5 hidden font-mono text-meta leading-snug text-relay-ink-2 md:line-clamp-2">{row?.summary ?? (revs.length ? `${revs.length} revision` : s.llm ? 'LLM' : 'code')}</span>
                  </span>
                </button>
                {active && revs.length > 1 && (
                  <div className="hidden flex-wrap gap-1 pb-1.5 pl-[50px] pt-0.5 md:flex">
                    {revs.map((r) => (
                      <button key={r} onClick={() => go(s.key, r)} aria-pressed={r === rev}
                        className={cx('rounded-[3px] border px-2 py-0.5 font-mono text-meta', r === rev ? 'border-(--ph) bg-(--ph) text-(--ph-on)' : 'border-relay-line text-relay-ink-2')}>
                        rev {r}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
