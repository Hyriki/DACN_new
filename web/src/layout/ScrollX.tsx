import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cx } from '../ui';

// A wide table in a narrow column: the box scrolls sideways, and while more columns are hidden on the right a
// fade on that edge says so (a clipped column with no cue reads as missing data). The scroller is positioned,
// so absolutely placed children (tooltips) are clipped with it instead of widening the page.

export function ScrollX({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    return () => { observer.disconnect(); el.removeEventListener('scroll', update); };
  }, []);
  return (
    <div className={cx('relative min-w-0', className)}>
      <div ref={box} className="relative overflow-x-auto">{children}</div>
      {more && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-sheet via-sheet/80 to-transparent" />}
    </div>
  );
}
