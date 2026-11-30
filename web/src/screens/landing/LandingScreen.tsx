import { useEffect } from 'react';
import { Closing } from './Closing';
import { Features } from './Features';
import { Footer } from './Footer';
import { Hero } from './Hero';
import { Journey } from './Journey';
import { Numbers } from './Numbers';
import { Showcase } from './Showcase';
import { TopBar, type LandingLinks } from './TopBar';

// The public front page (#/ when signed out, #/welcome always): the promise, the ten steps pinned
// while they scroll by, the studio itself, the measured results, and the way in. Unlike the studio
// it scrolls as one page, edge to edge.

export type { LandingLinks };

export function LandingScreen({ links, signedIn }: { links: LandingLinks; signedIn: boolean }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className="min-h-full overflow-x-clip">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
        className="sr-only z-40 bg-accent px-3 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
        Skip to content
      </a>
      <TopBar links={links} signedIn={signedIn} />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero links={links} signedIn={signedIn} />
        <Journey />
        <Showcase />
        <Numbers />
        <Features />
        <Closing links={links} signedIn={signedIn} />
      </main>
      <Footer />
    </div>
  );
}
