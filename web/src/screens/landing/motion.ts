import { useEffect, useRef, useState, type RefObject } from 'react';

// Scroll motion for the landing page, without a library. Elements reveal once when they come into
// view; pinned sections read how far the page has scrolled through them; figures count up. With
// reduced motion, reveals show at once, figures show their value, and scroll-linked parts still
// follow the scroll (that is not animation, it is position).

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** True once the element has come into view (and stays true). */
export function useInView<T extends Element>(threshold = 0.2): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (typeof IntersectionObserver === 'undefined' || reducedMotion()) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setShown(true);
        observer.disconnect();
      }
    }, { threshold, rootMargin: '0px 0px -8% 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold, shown]);
  return [ref, shown];
}

/** Calls `read` now, and on every scroll and resize (browsers fire scroll at most once a frame). */
function useOnScroll(read: () => void) {
  useEffect(() => {
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, [read]);
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * 0 → 1 while a tall section scrolls past a pinned (sticky) child: 0 when its top reaches the top
 * of the window, 1 when its bottom reaches the bottom.
 */
export function usePinnedProgress<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [progress, setProgress] = useState(0);
  const read = useRef(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const travel = rect.height - window.innerHeight;
    setProgress(travel > 0 ? clamp01(-rect.top / travel) : 1);
  }).current;
  useOnScroll(read);
  return [ref, progress];
}

/** 0 → 1 while an element rises from the bottom of the window to `until` (a share of its height). */
export function useEntryProgress<T extends HTMLElement>(until = 0.25): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [progress, setProgress] = useState(0);
  const read = useRef(() => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const h = window.innerHeight;
    setProgress(clamp01((h - top) / (h * (1 - until))));
  }).current;
  useOnScroll(read);
  return [ref, progress];
}

/** Counts from 0 to `value` over `ms` once `start` is true. */
export function useCountUp(value: number, start: boolean, ms = 1400): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (reducedMotion()) {
      setShown(value);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = clamp01((now - began) / ms);
      setShown(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, start, ms]);
  return shown;
}
