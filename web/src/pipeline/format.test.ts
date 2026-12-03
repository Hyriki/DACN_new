import { describe, expect, it } from 'vitest';
import { andList } from './format';

describe('andList', () => {
  it('joins with commas and a final "and"', () => {
    expect(andList([])).toBe('');
    expect(andList(['4.4'])).toBe('4.4');
    expect(andList(['4.4', '4.5'])).toBe('4.4 and 4.5');
    expect(andList(['4.4', '4.5', '4.6'])).toBe('4.4, 4.5 and 4.6');
  });
});
