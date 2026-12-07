import { describe, expect, it } from 'vitest';
import { createLatest } from './latest';

describe('createLatest', () => {
  it('drops an answer that comes back after a newer one was applied', () => {
    const latest = createLatest();
    const shown: string[] = [];
    const first = latest.begin();
    const second = latest.begin();
    expect(second(() => shown.push('second'))).toBe(true);
    expect(first(() => shown.push('first'))).toBe(false);
    expect(shown).toEqual(['second']);
  });

  it('applies answers that come back in order', () => {
    const latest = createLatest();
    const shown: string[] = [];
    const first = latest.begin();
    const second = latest.begin();
    first(() => shown.push('first'));
    second(() => shown.push('second'));
    expect(shown).toEqual(['first', 'second']);
  });

  it('lets an action result win over a GET that was in flight', () => {
    const latest = createLatest();
    const shown: string[] = [];
    const get = latest.begin();
    latest.now(() => shown.push('action'));
    expect(get(() => shown.push('stale get'))).toBe(false);
    const later = latest.begin();
    expect(later(() => shown.push('later get'))).toBe(true);
    expect(shown).toEqual(['action', 'later get']);
  });

  it('applies an answer once only', () => {
    const latest = createLatest();
    const apply = latest.begin();
    expect(apply(() => undefined)).toBe(true);
    expect(apply(() => undefined)).toBe(false);
  });
});
