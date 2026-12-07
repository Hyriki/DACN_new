import type { ReactNode } from 'react';

interface PageHeadProps {
  /** The accent line above the statement: which step or stage this is. */
  tag: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  /** Controls on the right: a revision picker, export links, the stage navigation. */
  right?: ReactNode;
}

/**
 * Head of a screen: an accent tag, the statement, one line of context. The controls share the row of the
 * statement, so they stay at the same height whatever the length of the lead.
 */
export function PageHead({ tag, title, lead, right }: PageHeadProps) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-meta uppercase tracking-[0.06em] text-accent">{tag}</div>
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="m-0 min-w-0 flex-[1_1_320px] text-title font-semibold tracking-[-0.02em]">{title}</h1>
        {right && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3.5 gap-y-2">{right}</div>}
      </div>
      {lead && <p className="m-0 mt-1 max-w-[92ch] text-ink-2">{lead}</p>}
    </div>
  );
}
