import { useCallback, useEffect, useRef, useState } from 'react';

// Whether a scrolling box has more content below what is shown, so the box can fade its bottom
// edge out instead of cutting a line in half with nothing to say there is more.

export function useFade<T extends HTMLElement>(contentKey: unknown) {
  const ref = useRef<T>(null);
  const [more, setMore] = useState(false);
  const update = useCallback(() => {
    const el = ref.current;
    setMore(!!el && el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  }, []);
  useEffect(() => {
    const el = ref.current;
    update();
    if (!el) return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update, contentKey]);
  return { ref, more, update };
}
