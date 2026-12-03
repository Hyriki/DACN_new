import { useEffect, useRef } from 'react';

export interface PollOptions {
  everyMs: number;
  /** The longest wait after failed calls; each failure doubles the wait up to here. */
  maxMs: number;
}

/** What polling needs from the page: whether it is visible, and word when that changes. */
export interface PollPage {
  hidden: () => boolean;
  onVisibility: (listener: () => void) => () => void;
}

const browserPage: PollPage = {
  hidden: () => document.visibilityState === 'hidden',
  onVisibility: (listener) => {
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  },
};

/**
 * Calls `tick` every `everyMs`, one call at a time. A call that throws doubles the wait (up to
 * `maxMs`); one that succeeds resets it. Nothing runs while the page is hidden; on return one call
 * runs at once. Returns the function that stops it.
 */
export function startPolling(tick: () => Promise<void>, { everyMs, maxMs }: PollOptions, page: PollPage = browserPage): () => void {
  let wait = everyMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let stopped = false;
  const schedule = () => {
    clearTimeout(timer);
    timer = !stopped && !page.hidden() ? setTimeout(run, wait) : undefined;
  };
  async function run() {
    busy = true;
    try {
      await tick();
      wait = everyMs;
    } catch {
      wait = Math.min(wait * 2, maxMs);
    }
    busy = false;
    schedule();
  }
  const unlisten = page.onVisibility(() => {
    clearTimeout(timer);
    if (!page.hidden() && !busy && !stopped) void run();
  });
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unlisten();
  };
}

/** startPolling while `enabled`; a new `tick` takes effect without restarting the timer. */
export function usePolling(tick: () => Promise<void>, enabled: boolean, options: PollOptions): void {
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  }, [tick]);
  const { everyMs, maxMs } = options;
  useEffect(() => (enabled ? startPolling(() => latest.current(), { everyMs, maxMs }) : undefined), [enabled, everyMs, maxMs]);
}
