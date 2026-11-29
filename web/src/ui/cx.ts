// Class-name helpers shared by every component.

/** Joins class names, dropping whatever is false, null or undefined. */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** Mono label: tags above titles, column heads, cell labels. */
export const TAG = 'font-mono text-tag tracking-[0.07em] text-muted';

/** Text fields: an ink boundary, the accent when focused. */
export const INPUT = cx(
  'w-full rounded-[2px] border border-ink bg-sheet px-3 py-2 text-body text-ink placeholder:text-muted',
  'focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-halo',
);
