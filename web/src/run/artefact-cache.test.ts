import { describe, expect, it, vi } from 'vitest';
import { cachedLoader } from './artefact-cache';

describe('cachedLoader', () => {
  it('loads a path once and hands out the same answer after that', async () => {
    const fetch = vi.fn(async (path: string) => `body of ${path}`);
    const load = cachedLoader(fetch);
    expect(await load('a.json')).toBe('body of a.json');
    expect(await load('a.json')).toBe('body of a.json');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('forgets a failed load, so asking again tries again', async () => {
    let fail = true;
    const fetch = vi.fn(async () => {
      if (fail) throw new Error('HTTP 500');
      return 'ok';
    });
    const load = cachedLoader(fetch);
    await expect(load('a.json')).rejects.toThrow('HTTP 500');
    fail = false;
    expect(await load('a.json')).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('shares one load between callers that ask while it is in flight', async () => {
    let finish: (v: string) => void = () => {};
    const fetch = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));
    const load = cachedLoader(fetch);
    const both = Promise.all([load('a.json'), load('a.json')]);
    finish('ok');
    expect(await both).toEqual(['ok', 'ok']);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
