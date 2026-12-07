import { EDGE } from './content';
import { useEntryProgress } from './motion';
import { Reveal } from './Reveal';
import { Shot } from './Shot';

// The studio itself: the result screen tilts up and grows to full width as it scrolls into view,
// then the clarification and run-history screens rise in beside each other.

export function Showcase() {
  const [ref, p] = useEntryProgress<HTMLDivElement>(0.3);
  const tilt = (1 - p) * 24;
  const scale = 0.8 + 0.2 * p;
  return (
    <section aria-labelledby="show-title" className="overflow-hidden bg-blueprint pb-[10vh] pt-[14vh]">
      <div className={EDGE}>
        <Reveal>
          <h2 id="show-title" className="m-0 max-w-[20ch] text-balance text-[clamp(2rem,1rem+3.6vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.04em]">
            Every answer, <span className="text-accent">on the drawing.</span>
          </h2>
        </Reveal>

        <div ref={ref} className="mt-[8vh] [perspective:1800px]">
          <div className="origin-top will-change-transform" style={{ transform: `rotateX(${tilt}deg) scale(${scale})` }}>
            <Shot eager title="Diagram · review" src="/screens/result.png"
              alt="The result screen: a UML component diagram of six components and two dependencies, open Solution Architect questions pinned to the components they affect, and the review decision on the drawn revision." />
          </div>
        </div>

        <div className="mt-[10vh] grid gap-8 lg:grid-cols-2 lg:gap-10">
          <Reveal className="min-w-0">
            <Shot title="Clarify · ask the Solution Architect" src="/screens/clarify.png"
              alt="The clarification screen: nine questions for the Solution Architect, each with three answer options and the recommended one marked as an assumption until the Solution Architect confirms it." />
          </Reveal>
          <Reveal delay={140} className="min-w-0">
            <Shot title="History · every run kept" src="/screens/history.png"
              alt="The run history screen: every run of a case with its state, components, dependencies, open questions, review and cost." />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
