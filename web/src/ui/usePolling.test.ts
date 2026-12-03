import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPolling, type PollPage } from './usePolling';

function fakePage() {
  let hidden = false;
  let listener = () => {};
  const page: PollPage = { hidden: () => hidden, onVisibility: (l) => ((listener = l), () => (listener = () => {})) };
  return { page, set: (h: boolean) => ((hidden = h), listener()) };
}

describe('startPolling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ticks on the interval and stops when told', async () => {
    const tick = vi.fn(async () => {});
    const stop = startPolling(tick, { everyMs: 100, maxMs: 800 }, fakePage().page);
    await vi.advanceTimersByTimeAsync(350);
    expect(tick).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it('doubles the wait after each failure up to the cap, and resets after a success', async () => {
    const at: number[] = [];
    let fail = true;
    const tick = vi.fn(async () => {
      at.push(Date.now());
      if (fail) throw new Error('down');
    });
    const start = Date.now();
    const stop = startPolling(tick, { everyMs: 100, maxMs: 400 }, fakePage().page);
    await vi.advanceTimersByTimeAsync(1500);
    expect(at.map((t) => t - start)).toEqual([100, 300, 700, 1100, 1500]);
    fail = false;
    await vi.advanceTimersByTimeAsync(400 + 100);
    expect(at.slice(-2).map((t) => t - start)).toEqual([1900, 2000]);
    stop();
  });

  it('pauses while the page is hidden and ticks at once when it is visible again', async () => {
    const tick = vi.fn(async () => {});
    const { page, set } = fakePage();
    const stop = startPolling(tick, { everyMs: 100, maxMs: 800 }, page);
    set(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).not.toHaveBeenCalled();
    set(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(tick).toHaveBeenCalledTimes(2);
    stop();
  });
});
