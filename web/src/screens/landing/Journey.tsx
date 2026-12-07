import { cx } from '../../ui';
import { ACTOR_TEXT, EDGE, STEPS, type Actor } from './content';
import { usePinnedProgress } from './motion';
import { StepVisual } from './visuals/StepVisual';

// "How it works", pinned to the screen while the page scrolls through a tall section: the track of
// the ten steps up to the initial component diagram (stages 4.2 and 4.3; the studio goes on to 4.8) fills from left to right, the current step stands large above it, and beside it a
// drawing on the biking2 case shows what the step does. Ink stations are code, white ones the LLM
// checked by code, orange ones a person.

const STATION: Record<Actor, { on: string; text: string }> = {
  code: { on: 'border-ink bg-ink text-white', text: 'text-ink' },
  llm: { on: 'border-ink bg-sheet text-ink', text: 'text-ink' },
  person: { on: 'border-wait bg-wait text-white', text: 'text-wait' },
};
const LAST = STEPS.length - 1;

export function Journey() {
  const [ref, progress] = usePinnedProgress<HTMLElement>();
  const at = progress * LAST;
  const active = Math.min(LAST, Math.round(at));
  const step = STEPS[active]!;

  return (
    <section ref={ref} id="how" tabIndex={-1} aria-labelledby="how-title" className="relative h-[360vh] bg-blueprint outline-none">
      <div className={`${EDGE} sticky top-0 flex h-[100svh] flex-col justify-center gap-[3.5vh] pb-[3vh] pt-[84px]`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="how-title" className="m-0 text-[clamp(1.75rem,1rem+2.6vw,3.25rem)] font-semibold leading-none tracking-[-0.03em]">
            Ten steps to the first diagram. <span className="text-accent">You decide.</span>
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 font-mono text-tag uppercase tracking-[0.08em] text-ink-2">
            {(Object.keys(ACTOR_TEXT) as Actor[]).map((a) => (
              <li key={a} className="flex items-center gap-2"><span aria-hidden className={cx('size-3 rounded-full border-2', STATION[a].on)} />{ACTOR_TEXT[a]}</li>
            ))}
          </ul>
        </div>

        <div className="grid min-h-0 flex-1 items-center gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-12">
          <div aria-live="polite" key={active} className="rise-in flex items-end gap-x-6 lg:block">
            <span aria-hidden className={cx('block font-mono text-[clamp(3rem,1rem+6vw,8.5rem)] font-semibold leading-[0.85] tracking-[-0.06em]', STATION[step.actor].text)}>{step.mark}</span>
            <div className="min-w-0 lg:mt-4">
              <div className="text-[clamp(1.6rem,1rem+2.6vw,4rem)] font-semibold leading-none tracking-[-0.04em]">{step.name}</div>
              <div className="mt-2 text-[clamp(1rem,0.85rem+0.5vw,1.4rem)] text-ink-2 lg:mt-3">{step.line}</div>
            </div>
          </div>
          <figure className="m-0 min-w-0 overflow-hidden rounded-[3px] border-[1.5px] border-ink bg-sheet shadow-[8px_8px_0_var(--color-shade)]">
            <figcaption className="flex items-center justify-between gap-3 bg-ink px-4 py-1.5 font-mono text-tag uppercase tracking-[0.08em] text-white">
              <span>Fig. {step.mark} · {step.name}</span>
              <span className="hidden text-white/60 sm:inline">{ACTOR_TEXT[step.actor]}</span>
            </figcaption>
            <div className="mx-auto aspect-[640/360] max-h-[50vh] w-full max-w-[calc(50vh*16/9)] p-3 sm:p-4">
              <StepVisual step={active} />
            </div>
          </figure>
        </div>

        <ol className="relative m-0 grid list-none grid-cols-10 p-0" aria-label="The ten steps of stages 4.2 and 4.3, up to the initial component diagram">
          <span aria-hidden className="absolute left-[5%] right-[5%] top-[13px] h-[3px] bg-line sm:top-[15px]" />
          <span aria-hidden className="absolute left-[5%] top-[13px] h-[3px] bg-accent sm:top-[15px]" style={{ width: `${(at / LAST) * 90}%` }} />
          {STEPS.map((s, i) => {
            const lit = i <= active;
            return (
              <li key={s.mark} className="relative flex flex-col items-center text-center" aria-current={i === active ? 'step' : undefined}>
                <span className={cx('relative grid size-7 place-items-center rounded-full border-2 font-mono text-[11px] font-semibold transition-all duration-300 sm:size-8 sm:text-[12px]',
                  lit ? STATION[s.actor].on : 'border-rule bg-sheet text-muted', i === active && 'scale-110 shadow-[0_0_0_5px_var(--color-accent-halo)] sm:scale-125')}>
                  {s.mark}
                </span>
                <span className={cx('mt-3 hidden text-meta font-semibold leading-tight transition-colors md:block', lit ? 'text-ink' : 'text-muted')}>{s.name}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
