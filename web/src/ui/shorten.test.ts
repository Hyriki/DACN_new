import { describe, expect, it } from 'vitest';
import { shortName } from './shorten';

describe('shortName', () => {
  it('keeps a short name as it is', () => {
    expect(shortName('Mandator System')).toBe('Mandator System');
    expect(shortName('Campaign, Client attribute definition +25 more')).toBe('Campaign, Client attribute definition +25 more');
  });
  it('shows the first joined name and how many more', () => {
    expect(shortName('Campaign Instance Management + Data Deletion and Campaign Closure + Mandator Data Isolation'))
      .toBe('Campaign Instance Management +2 more');
    expect(shortName('Virtual machine · Campaign Instance Management + Result Processing + Campaign Reporting'))
      .toBe('Virtual machine · Campaign Instance Management +2 more');
  });
  it('clips a long single name or a long first name', () => {
    expect(shortName('a'.repeat(60), 20)).toBe(`${'a'.repeat(19)}…`);
    expect(shortName(`${'b'.repeat(60)} + c`, 30)).toBe(`${'b'.repeat(21)}… +1 more`);
  });
  it('ignores empty parts', () => {
    expect(shortName('Alpha +  + ')).toBe('Alpha');
    expect(shortName(' + Alpha')).toBe('Alpha');
  });
});
