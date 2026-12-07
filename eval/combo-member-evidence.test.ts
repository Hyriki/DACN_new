import { describe, expect, it } from 'vitest';
import type { Style } from '../src/steps/12-style/contract.js';
import { supportedCombination, topThreeHits } from './combo-member-evidence.js';

describe('L2 member evidence', () => {
  it('keeps singleton hypotheses and requires evidence for every member of a peer set', () => {
    const confirmed = new Set<Style>(['microkernel', 'pipeline']);
    expect(supportedCombination(['layered'], confirmed)).toBe(true);
    expect(supportedCombination(['microkernel', 'pipeline'], confirmed)).toBe(true);
    expect(supportedCombination(['layered', 'microkernel', 'pipeline'], confirmed)).toBe(false);
    expect(supportedCombination(['microkernel', 'pipeline'], new Set(['pipeline']))).toBe(false);
  });

  it('counts containment in one of the first three predictions and exact set equality irrespective of order', () => {
    const ranked: { styles: Style[] }[] = [
      { styles: ['microkernel', 'pipeline'] }, { styles: ['layered'] },
      { styles: ['space_based'] }, { styles: ['pipeline'] },
    ];
    expect(topThreeHits(ranked, ['pipeline'])).toEqual({ exact: false, contains: true });
    expect(topThreeHits(ranked, ['pipeline', 'microkernel'])).toEqual({ exact: true, contains: true });
    expect(topThreeHits(ranked, ['layered', 'pipeline'])).toEqual({ exact: false, contains: false });
  });
});
