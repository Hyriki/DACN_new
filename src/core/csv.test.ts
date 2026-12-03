import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';

describe('parseCsv', () => {
  it('reads quoted fields with commas, escaped quotes and line breaks', () => {
    const rows = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\n2,"two\nlines",\n\n');
    expect(rows).toEqual([
      { a: '1', b: 'x, y', c: 'say "hi"' },
      { a: '2', b: 'two\nlines', c: '' },
    ]);
  });

  it('fills missing trailing cells with empty strings and ignores a BOM', () => {
    expect(parseCsv('﻿id,v\nA')).toEqual([{ id: 'A', v: '' }]);
  });

  it('returns no rows for empty text', () => {
    expect(parseCsv('')).toEqual([]);
  });
});
