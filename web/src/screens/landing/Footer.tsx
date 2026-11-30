import { EDGE, LICENSE_URL, REPO_URL, REPORT_URL } from './content';

const LINK = 'rounded-[2px] text-white/70 no-underline hover:text-white';

export function Footer() {
  return (
    <footer className="bg-ink text-white">
      <div className={`${EDGE} flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-7 font-mono text-meta`}>
        <span className="text-white/70">Component Model Studio · HCMUT capstone</span>
        <nav aria-label="Project" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <a href={REPO_URL} className={LINK} rel="noreferrer">GitHub</a>
          <a href={REPORT_URL} className={LINK} rel="noreferrer">Design report</a>
          <a href={LICENSE_URL} className={LINK} rel="noreferrer">MIT License</a>
        </nav>
      </div>
    </footer>
  );
}
