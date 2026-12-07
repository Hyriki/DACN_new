import { describe, expect, it } from 'vitest';
import { loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { loadInputs, sweep } from './combo-sensitivity.js';

// The sensitivity sweep of the combination plans on a small grid: the baseline setting reproduces
// itself, and a different setting is measured against it.

describe('combination plan sensitivity', () => {
  const k = loadKnowledge();
  const inputs = loadInputs().slice(0, 6).map((x) => x.input);

  it('scores the baseline setting as fully stable and another setting within [0, 1]', () => {
    const rows = sweep(inputs, k, { alpha: [1, 0.5], rho: [k.params.comboSizePenalty], piRaw: [k.params.piRaw] });
    const base = rows.find((r) => r.alpha === 1)!;
    expect(base).toMatchObject({ cases: 6, samePlan: 1, sameLevel1: 1, top3Overlap: 1 });
    const other = rows.find((r) => r.alpha === 0.5)!;
    for (const v of [other.samePlan, other.sameLevel1, other.top3Overlap, other.multiStyle]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
