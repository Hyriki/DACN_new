import type { ReactNode } from 'react';
import { cx } from '../../ui';
import type { LandingLinks } from './TopBar';

// The title block in the corner of the hero sheet, as on an engineering drawing: what the sheet
// is, who drew, checked and approved it (the promise of the studio in three fields), and the way in.

const LABEL = 'block font-mono text-[10px] uppercase tracking-[0.12em] text-accent-halo/70';
const CTA = 'inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap px-5 font-semibold no-underline transition';

function Cell({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('min-w-0 px-4 py-2.5', className)}>
      <span className={LABEL}>{label}</span>
      <span className="mt-0.5 block truncate font-semibold">{children}</span>
    </div>
  );
}

export function TitleBlock({ links, signedIn }: { links: LandingLinks; signedIn: boolean }) {
  return (
    <div className="rise-in w-full border-t-2 border-accent-halo/80 bg-ink lg:w-[520px] lg:border-l-2" style={{ animationDelay: '2300ms' }}>
      <div className="grid grid-cols-[1fr_auto] divide-x divide-accent-halo/30 border-b border-accent-halo/30">
        <Cell label="Project">Component Model Studio</Cell>
        <Cell label="Sheet" className="text-right">1 / 1</Cell>
      </div>
      <div className="grid grid-cols-3 divide-x divide-accent-halo/30 border-b border-accent-halo/30">
        <Cell label="Drawn">LLM</Cell>
        <Cell label="Checked">Code</Cell>
        <Cell label="Approved" className="text-accent-halo">You</Cell>
      </div>
      <div className="flex">
        {signedIn ? (
          <a href={links.studio} className={cx(CTA, 'bg-accent text-white hover:brightness-110')}>Open the studio <span aria-hidden>→</span></a>
        ) : (
          <>
            <a href={links.signUp} className={cx(CTA, 'bg-accent text-white hover:brightness-110')}>Get started <span aria-hidden>→</span></a>
            <a href={links.signIn} className={cx(CTA, 'border-l border-accent-halo/30 text-white hover:bg-white/10')}>Sign in</a>
          </>
        )}
      </div>
    </div>
  );
}
