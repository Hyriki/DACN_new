import { HeroDiagram } from './HeroDiagram';
import { TitleBlock } from './TitleBlock';
import type { LandingLinks } from './TopBar';

// The first screen is a drawing sheet: a double frame with zone letters and numbers on its edges,
// the component model drawn across the whole sheet, the promise running through it like a section
// line, and the title block in the corner, where the sheet is drawn, checked and approved and
// where the way in sits. The promise crosses the drawing only from xl; on narrower sheets it would
// cover the lower boxes, so it sits under the drawing instead.

const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const ROWS = ['1', '2', '3', '4'];
const ZONE = 'flex font-mono text-[10px] tracking-[0.1em] text-accent-halo/70';

function Zones({ labels, side }: { labels: string[]; side: 'top' | 'bottom' | 'left' | 'right' }) {
  const horizontal = side === 'top' || side === 'bottom';
  const place = { top: 'inset-x-[22px] top-0 h-[22px]', bottom: 'inset-x-[22px] bottom-0 h-[22px]', left: 'inset-y-[22px] left-0 w-[22px] flex-col', right: 'inset-y-[22px] right-0 w-[22px] flex-col' }[side];
  return (
    <div aria-hidden className={`${ZONE} absolute ${place}`}>
      {labels.map((l, i) => (
        <span key={l} className={`rise-in flex flex-1 items-center justify-center ${i > 0 ? (horizontal ? 'border-l' : 'border-t') : ''} border-accent-halo/25`}
          style={{ animationDelay: `${200 + i * 40}ms` }}>
          {l}
        </span>
      ))}
    </div>
  );
}

export function Hero({ links, signedIn }: { links: LandingLinks; signedIn: boolean }) {
  return (
    <section aria-labelledby="hero-title" className="relative bg-blueprint-dark px-2 pb-3 pt-[72px] text-white sm:px-4 sm:pb-5 lg:min-h-[100svh]">
      <div className="rise-in relative flex min-h-[calc(100svh-88px)] flex-col border-[1.5px] border-accent-halo/60">
        <Zones labels={COLS} side="top" />
        <Zones labels={COLS} side="bottom" />
        <Zones labels={ROWS} side="left" />
        <Zones labels={ROWS} side="right" />

        <div className="relative m-[22px] flex flex-1 flex-col border-2 border-accent-halo/80">
          <div className="relative min-h-[34vh] flex-1 p-4 sm:p-8 lg:p-10">
            <div className="mx-auto aspect-[720/1010] w-full max-w-[560px] lg:hidden"><HeroDiagram layout="tall" /></div>
            <div className="absolute hidden lg:inset-x-12 lg:bottom-6 lg:top-10 lg:block xl:bottom-28"><HeroDiagram layout="wide" /></div>

            <div className="rise-in relative z-10 hidden xl:absolute xl:inset-x-0 xl:top-1/2 xl:block xl:-translate-y-[60%]" style={{ animationDelay: '350ms' }}>
              <div className="relative border-y border-dashed border-accent-halo/50 bg-ink/90 px-12 py-5 backdrop-blur-[2px]">
                <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-accent-halo/70">A</span>
                <span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-accent-halo/70">A</span>
                <Headline />
              </div>
            </div>
          </div>

          <div className="relative z-10 px-4 pb-5 sm:px-8 xl:hidden"><Headline /></div>

          <div className="flex flex-col-reverse gap-4 lg:flex-row lg:items-end lg:justify-between xl:absolute xl:inset-x-0 xl:bottom-0">
            <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 px-4 pb-4 font-mono text-[11px] uppercase tracking-[0.1em] text-white/60 sm:px-8 lg:pb-5">
              <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full bg-white" />explicit</li>
              <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full border-2 border-line" />inferred</li>
              <li className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-full bg-wait" />unknown</li>
            </ul>
            <TitleBlock links={links} signedIn={signedIn} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Headline() {
  return (
    <h1 id="hero-title" className="m-0 text-center text-[clamp(2.4rem,0.6rem+5.2vw,6.6rem)] text-balance font-semibold leading-[0.95] tracking-[-0.045em]">
      <span className="block xl:inline">Requirements in. </span><span className="block text-accent-halo xl:inline">Architecture out.</span>
    </h1>
  );
}
