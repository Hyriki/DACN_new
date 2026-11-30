import { EDGE } from './content';
import { Reveal } from './Reveal';
import type { LandingLinks } from './TopBar';

// The last screenful: one line and the way in, on the accent blue.

export function Closing({ links, signedIn }: { links: LandingLinks; signedIn: boolean }) {
  return (
    <section aria-labelledby="closing-title" className="bg-accent py-[16vh] text-white">
      <Reveal className={`${EDGE} flex flex-wrap items-end justify-between gap-10`}>
        <h2 id="closing-title" className="m-0 max-w-[12ch] text-hero font-semibold tracking-[-0.045em]">Draw your first model.</h2>
        <a href={signedIn ? links.studio : links.signUp}
          className="inline-flex h-14 items-center gap-3 whitespace-nowrap rounded-[2px] border-[1.5px] border-white bg-white px-8 text-lead font-semibold text-accent no-underline transition hover:bg-transparent hover:text-white">
          {signedIn ? 'Open the studio' : 'Get started'} <span aria-hidden>→</span>
        </a>
      </Reveal>
    </section>
  );
}
