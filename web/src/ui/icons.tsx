import { cx } from './cx';

// The few drawn marks of the UI. Decorative ones are hidden from screen readers; Check is read out.

export const Lock = ({ className = 'size-[13px]' }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" className={cx('flex-none', className)}>
    <rect x="2.5" y="5.5" width="7" height="5" rx="1" />
    <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" />
  </svg>
);

export const Chevron = ({ up, className = 'size-[10px]' }: { up?: boolean; className?: string }) => (
  <svg aria-hidden viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" className={cx('flex-none', className)}>
    <path d={up ? 'M2.5 7.5 6 4l3.5 3.5' : 'M2.5 4.5 6 8l3.5-3.5'} />
  </svg>
);

/** A drawn checkbox: filled when the thing is there, a dashed outline when it is not. */
export function Check({ on, label }: { on: boolean; label: string }) {
  if (!on) return <span role="img" aria-label={label} className="inline-block size-[18px] flex-none rounded-[2px] border-[1.5px] border-dashed border-lock" />;
  return (
    <svg role="img" aria-label={label} viewBox="0 0 18 18" className="size-[18px] flex-none">
      <rect width="18" height="18" rx="2" className="fill-ink" />
      <path d="M4.5 9.5 7.5 12.5 13.5 6" fill="none" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

export const Spinner = () => (
  <span aria-hidden className="inline-block size-3 flex-none animate-spin rounded-full border-2 border-current border-r-transparent" />
);

/** The product mark: a UML component. */
export const Logo = () => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-6">
    <rect x="7" y="4" width="14" height="16" />
    <rect x="3" y="8" width="8" height="3" fill="#fff" />
    <rect x="3" y="13" width="8" height="3" fill="#fff" />
  </svg>
);
