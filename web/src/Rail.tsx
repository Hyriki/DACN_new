import { useRun } from './context';
import { PHASES, revisionsOf, rowOf, statusOf, STEPS, type Phase, type StepStatus } from './meta';
import { cx, PH, Spinner } from './ui';

// The pipeline as a signalled line, grouped like report Figure 4.3: each step is a station with a
// lamp (green done, yellow running or waiting, red failed, dark idle). The loop group has a passing
// loop drawn beside it. Loop steps list their revisions.

const NODE: Record<StepStatus, string> = {
  done: 'bg-lamp-green text-white shadow-[0_0_12px_rgba(31,154,85,0.7)]',
  running: 'bg-lamp-yellow text-[#16201a] shadow-[0_0_12px_rgba(229,163,27,0.8)] animate-blink',
  waiting: 'bg-lamp-yellow text-[#16201a] shadow-[0_0_12px_rgba(229,163,27,0.7)]',
  failed: 'bg-lamp-red text-white shadow-[0_0_12px_rgba(210,58,46,0.8)]',
  idle: 'bg-socket text-relay-ink-2',
};
const ICON: Record<StepStatus, string> = { done: '✓', failed: '!', running: '', waiting: '?', idle: '' };

export function Rail({ current, rev }: { current: string; rev?: number }) {
  const { detail, go } = useRun();
  const phases = Object.keys(PHASES) as Phase[];

  return (
    <nav aria-label="Các bước pipeline"
      className="flex gap-2 overflow-x-auto border-b-[3px] border-ink bg-relay p-2.5 text-relay-ink md:sticky md:top-[63px] md:block md:h-[calc(100vh-63px)] md:self-start md:overflow-y-auto md:border-b-0 md:border-r-[3px] md:px-3.5 md:pb-9 md:pt-[18px]">
      <button onClick={() => go('overview')}
        className={cx('flex flex-none items-center gap-2.5 rounded-md border-2 px-3 py-2.5 text-left font-display text-sm font-bold uppercase tracking-[0.12em] text-white md:mb-1.5 md:w-full',
          current === 'overview' ? 'border-lamp-white bg-relay-2' : 'border-relay-line hover:border-lamp-white hover:bg-relay-2')}>
        <span aria-hidden className="text-base text-lamp-yellow">◎</span> Tổng quan run
      </button>
      {phases.map((phase) => (
        <div key={phase} className={cx('relative flex flex-none gap-1 md:block md:pb-0.5 md:pt-3.5', PH[phase])}>
          <p className="mb-2 ml-1 hidden rounded-[3px] bg-(--ph) px-2 py-0.5 font-display text-[11.5px] font-bold uppercase tracking-[0.16em] text-white md:inline-block">{PHASES[phase].label}</p>
          <span aria-hidden className="absolute bottom-[22px] left-[21px] top-[50px] hidden w-1 rounded-sm bg-[#3d4943] md:block" />
          {phase === 'refine' && (
            <span aria-hidden className="absolute bottom-[18px] right-1 top-[54px] hidden w-4 rounded-r-[14px] border-4 border-l-0 border-[#3d4943] md:block">
              <span className="absolute -right-2.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-(--ph) text-xs text-white">↺</span>
            </span>
          )}
          {STEPS.filter((s) => s.phase === phase).map((s) => {
            const status = statusOf(detail, s.key);
            const revs = s.loop ? revisionsOf(detail, s.key) : [];
            const row = s.loop ? undefined : rowOf(detail, s.key);
            const active = current === s.key;
            return (
              <div key={s.key} className="relative">
                <button onClick={() => go(s.key, s.loop ? (revs.includes(rev ?? -1) ? rev : revs[0]) : undefined)}
                  className={cx('relative my-[3px] flex items-center gap-3 rounded-md px-2 py-[7px] text-left md:w-[calc(100%-22px)]',
                    active ? 'bg-relay-2 shadow-[inset_0_0_0_2px_var(--ph)]' : 'hover:bg-relay-2')}>
                  <span className={cx('relative z-[1] grid size-[30px] flex-none place-items-center rounded-full border-[3px] border-[#0f1512] font-mono text-xs font-bold', NODE[status])}>
                    {status === 'running' ? <Spinner /> : ICON[status] || s.n}
                  </span>
                  <span className="grid min-w-0">
                    <span className="font-display text-base font-bold uppercase leading-[1.1] tracking-[0.06em] text-white">{s.short}</span>
                    <span className="mt-0.5 hidden truncate font-mono text-[11.5px] text-relay-ink-2 md:block">{row?.summary ?? (revs.length ? `${revs.length} revision` : s.llm ? 'LLM' : 'code')}</span>
                  </span>
                </button>
                {active && revs.length > 1 && (
                  <div className="hidden flex-wrap gap-1 pb-1.5 pl-[50px] pt-0.5 md:flex">
                    {revs.map((r) => (
                      <button key={r} onClick={() => go(s.key, r)}
                        className={cx('rounded-[3px] border px-2 py-0.5 font-mono text-[11px]', r === rev ? 'border-(--ph) bg-(--ph) text-white' : 'border-relay-line text-relay-ink-2')}>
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
