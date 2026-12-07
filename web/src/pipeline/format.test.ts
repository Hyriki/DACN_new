import { describe, expect, it } from 'vitest';
import { andList, fmtRun, fmtTime } from './format';

describe('andList', () => {
  it('joins with commas and a final "and"', () => {
    expect(andList([])).toBe('');
    expect(andList(['4.4'])).toBe('4.4');
    expect(andList(['4.4', '4.5'])).toBe('4.4 and 4.5');
    expect(andList(['4.4', '4.5', '4.6'])).toBe('4.4, 4.5 and 4.6');
  });
});

describe('dates', () => {
  // Built in local time, like the screen shows them, so the test holds in any time zone.
  const local = new Date(2026, 11, 5, 22, 44, 7);

  it('writes a time with the month by name, so 05-12 cannot be read as 12 May', () => {
    expect(fmtTime(local.toISOString())).toBe('5 Dec 22:44');
    expect(fmtTime(new Date(2026, 0, 9, 7, 3).toISOString())).toBe('9 Jan 07:03');
    expect(fmtTime(null)).toBeNull();
    expect(fmtTime('not a date')).toBeNull();
  });

  it('reads a run id as its UTC start time and keeps other ids as they are', () => {
    const id = local.toISOString().replace(/:/g, '-').replace('.', '-');
    expect(fmtRun(id)).toBe('5 Dec 22:44');
    expect(fmtRun('eval-clinic-2026-12-05')).toBe('eval-clinic-2026-12-05');
  });
});
