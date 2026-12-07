import { describe, expect, it } from 'vitest';
import { invalidText, readGiven } from './given';

describe('readGiven', () => {
  it('reads JSON text as its value', () => {
    expect(readGiven('{"title":"Clinic"}', 'Pasted JSON')).toEqual({ ok: true, value: { title: 'Clinic' } });
  });

  it('keeps the origin of text that is not JSON, so the label and the error name the same input', () => {
    const given = readGiven('{"title":', 'bad.json');
    expect(given.ok).toBe(false);
    if (given.ok) return;
    expect(given.invalid.origin).toBe('bad.json');
    expect(invalidText(given.invalid)).toMatch(/^bad\.json: not valid JSON \(.+\)\.$/);
  });
});
