import { EDGE, FEATURES } from './content';
import { Reveal } from './Reveal';

// Six promises, one line each, on a full-width grid ruled like a drawing's title block. Each cell
// draws its own border (overlapping its neighbours') so nothing dark shows while cells rise in.

export function Features() {
  return (
    <section aria-labelledby="features-title" className="bg-blueprint py-[14vh]">
      <div className={EDGE}>
        <Reveal>
          <h2 id="features-title" className="m-0 max-w-[14ch] text-[clamp(2rem,1rem+3.6vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.04em]">
            Nothing <span className="text-accent">made up.</span>
          </h2>
        </Reveal>
        <ul className="m-0 mt-[8vh] grid list-none pl-[1.5px] pt-[1.5px] sm:grid-cols-2 xl:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 3) * 110} className="-ml-[1.5px] -mt-[1.5px] border-[1.5px] border-ink bg-sheet p-8 hover:bg-accent-soft lg:p-10">
              <span className="font-mono text-meta text-accent">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="m-0 mt-6 text-[clamp(1.4rem,1rem+1.2vw,2.1rem)] font-semibold leading-tight tracking-[-0.02em]">{f.title}</h3>
              <p className="m-0 mt-2 text-lead font-normal text-ink-2">{f.line}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
