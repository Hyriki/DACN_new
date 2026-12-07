import { describe, expect, it } from 'vitest';
import { fitScale, MAX_FIT, READABLE, startScale } from './zoom';

describe('fitScale', () => {
  it('shows the whole drawing', () => {
    expect(fitScale({ w: 900, h: 450 }, { w: 1800, h: 450 })).toBe(0.5);
    expect(fitScale({ w: 900, h: 450 }, { w: 900, h: 900 })).toBe(0.5);
  });
  it('enlarges a small drawing only up to MAX_FIT', () => {
    expect(fitScale({ w: 900, h: 900 }, { w: 100, h: 100 })).toBe(MAX_FIT);
  });
  it('falls back to 1 before anything is measured', () => {
    expect(fitScale({ w: 0, h: 0 }, { w: 100, h: 100 })).toBe(1);
  });
});

describe('startScale', () => {
  it('opens a drawing that fits readably as a whole', () => {
    expect(startScale({ w: 900, h: 500 }, { w: 600, h: 400 })).toBe(1.25);
  });
  it('opens a tall drawing at the width of the frame when that is readable', () => {
    // mama-crm style: fits as a whole only at 0.25, fits the width at 0.9.
    expect(startScale({ w: 900, h: 500 }, { w: 1000, h: 2000 })).toBe(0.9);
  });
  it('never opens below the readable scale', () => {
    // A 1882 x 2125 component diagram in a 1000 x 420 canvas would fit at 0.2.
    expect(startScale({ w: 1000, h: 420 }, { w: 1882, h: 2125 })).toBe(READABLE);
    // A 4011 x 524 deployment diagram.
    expect(startScale({ w: 900, h: 440 }, { w: 4011, h: 524 })).toBe(READABLE);
  });
  it('does not enlarge a tall, narrow drawing past its own size', () => {
    expect(startScale({ w: 1200, h: 400 }, { w: 600, h: 3000 })).toBe(1);
  });
});
