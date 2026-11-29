import { useState, type ReactNode } from 'react';

const SWITCH = 'w-full border-t border-line-2 bg-wash px-3.5 py-2 text-left text-meta font-semibold text-accent underline-offset-2 hover:underline';

/** The first `n` items of a list and a switch for the rest (null when there is no rest). */
export function useMore<T>(items: T[], n: number): { shown: T[]; more: ReactNode } {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, n);
  const more = items.length > n ? (
    <button type="button" onClick={() => setAll(!all)} className={SWITCH}>
      {all ? 'Show less' : `Show ${items.length - n} more`}
    </button>
  ) : null;
  return { shown, more };
}
