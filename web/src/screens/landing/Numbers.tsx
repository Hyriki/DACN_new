import { EDGE, FIGURES, type Figure } from './content';
import { useCountUp, useInView } from './motion';
import { Reveal } from './Reveal';

// The benchmark in three figures on the night-blue sheet, counting up when they come into view.

function Count({ figure, start }: { figure: Figure; start: boolean }) {
  const value = useCountUp(figure.value, start);
  return (
    <>
      <span className="sr-only">{figure.value.toFixed(figure.decimals)}{figure.suffix ?? ''}</span>
      <span aria-hidden>{value.toFixed(figure.decimals)}</span>
      {figure.suffix && <span aria-hidden className="ml-1 text-[0.35em] font-medium tracking-normal text-white/50">{figure.suffix}</span>}
    </>
  );
}

export function Numbers() {
  const [ref, shown] = useInView<HTMLDListElement>(0.35);
  return (
    <section id="numbers" tabIndex={-1} aria-labelledby="numbers-title" className="bg-blueprint-dark py-[16vh] text-white outline-none">
      <div className={EDGE}>
        <Reveal>
          <h2 id="numbers-title" className="m-0 font-mono text-meta font-normal uppercase tracking-[0.14em] text-accent-halo">
            Measured on a case it had never seen
          </h2>
        </Reveal>
        <dl ref={ref} className="m-0 mt-[8vh] grid gap-y-14 md:grid-cols-3 md:gap-x-10">
          {FIGURES.map((f, i) => (
            <Reveal key={f.label} delay={i * 140} className="flex flex-col border-t border-white/25 pt-6">
              <dt className="order-2 mt-4 text-lead font-semibold">{f.label}</dt>
              <dd className="order-1 m-0 text-mega font-semibold tabular-nums tracking-[-0.035em]"><Count figure={f} start={shown} /></dd>
              <dd className="order-3 m-0 mt-1 font-mono text-meta text-white/55">{f.before}</dd>
            </Reveal>
          ))}
        </dl>
      </div>
    </section>
  );
}
