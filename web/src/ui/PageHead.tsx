import type { ReactNode } from 'react';

interface PageHeadProps {
  /** The accent line above the statement: which step or stage this is. */
  tag: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  /** Controls on the right: a revision picker, export links. */
  right?: ReactNode;
}

/** Head of a screen: an accent tag, the statement, one line of context. */
export function PageHead({ tag, title, lead, right }: PageHeadProps) {
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      <div className="min-w-0 flex-[1_1_320px]">
        <div className="font-mono text-meta uppercase tracking-[0.06em] text-accent">{tag}</div>
        <h1 className="m-0 mt-0.5 text-title font-semibold tracking-[-0.02em]">{title}</h1>
        {lead && <p className="m-0 mt-1 max-w-[92ch] text-ink-2">{lead}</p>}
      </div>
      {right && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3.5 gap-y-2">{right}</div>}
    </div>
  );
}
