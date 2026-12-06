import { describe, expect, it } from 'vitest';
import { observations, suspects } from './compat-observed.js';

describe('compatibility tables against observed systems', () => {
  const obs = observations();

  it('every observed pair names styles the tables know', () => {
    expect(obs.length).toBeGreaterThan(0);
    for (const o of obs) expect(o.value, `${o.system}: ${o.a}|${o.b}`).not.toBeUndefined();
  });

  it('lists the observed pairs the table excludes (suspect cells, kept here until resolved)', () => {
    expect(suspects(obs).map((o) => `${o.relation}:${o.a}|${o.b}`).sort()).toEqual([
      'same_level:event_driven|pipeline', 'same_level:layered|microservices', 'same_level:layered|microservices',
    ]);
  });
});
