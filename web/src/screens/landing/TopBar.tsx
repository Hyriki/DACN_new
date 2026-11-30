import { useEffect, useState, type MouseEvent } from 'react';
import { cx, Logo } from '../../ui';
import { EDGE, REPO_URL } from './content';

// The bar on top of the landing page: clear over the night-blue hero, a white sheet once the page
// scrolls. The address is a hash route, so section links scroll instead of changing it.

export interface LandingLinks {
  signIn: string;
  signUp: string;
  /** Into the studio, for a user who is already signed in. */
  studio: string;
}

/** Scrolls to a section of the page and moves the focus there. */
export function jump(e: MouseEvent, id: string) {
  e.preventDefault();
  const target = document.getElementById(id);
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  target?.focus({ preventScroll: true });
}

const BUTTON = 'inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[2px] border-[1.5px] px-4 font-semibold no-underline transition-colors';

export function TopBar({ links, signedIn }: { links: LandingLinks; signedIn: boolean }) {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const read = () => setSolid(window.scrollY > 24);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, []);

  const nav = cx('rounded-[2px] font-medium no-underline transition-colors', solid ? 'text-ink-2 hover:text-ink' : 'text-white/75 hover:text-white');
  return (
    <header className={cx('fixed inset-x-0 top-0 z-30 transition-[background-color,border-color,color] duration-300',
      solid ? 'border-b-[1.5px] border-ink bg-sheet text-ink' : 'border-b-[1.5px] border-transparent bg-transparent text-white')}>
      <div className={`${EDGE} flex h-16 items-center gap-8`}>
        <a href={signedIn ? links.studio : '#/'} className="flex min-w-0 items-center gap-2.5 no-underline">
          <span className={cx('grid place-items-center rounded-[2px] text-ink', !solid && 'bg-white p-0.5')}><Logo /></span>
          <span className="hidden truncate text-[16px] font-semibold tracking-[-0.01em] sm:inline">Component Model Studio</span>
        </a>
        <nav aria-label="Page" className="hidden items-center gap-6 md:flex">
          <a href="#how" onClick={(e) => jump(e, 'how')} className={nav}>How it works</a>
          <a href="#numbers" onClick={(e) => jump(e, 'numbers')} className={nav}>Results</a>
          <a href={REPO_URL} className={nav} rel="noreferrer">GitHub</a>
        </nav>
        <div className="ml-auto flex flex-none items-center gap-2.5">
          {signedIn ? (
            <a href={links.studio} className={cx(BUTTON, 'border-accent bg-accent text-white hover:brightness-110')}>Open the studio <span aria-hidden>→</span></a>
          ) : (
            <>
              <a href={links.signIn} className={cx(BUTTON, solid ? 'border-ink text-ink hover:bg-wash' : 'border-white/60 text-white hover:border-white hover:bg-white/10')}>Sign in</a>
              <a href={links.signUp} className={cx(BUTTON, 'hidden border-accent bg-accent text-white hover:brightness-110 sm:inline-flex')}>Get started</a>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
