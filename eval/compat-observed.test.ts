import { describe, expect, it } from 'vitest';
import { observations, suspects } from './compat-observed.js';

describe('compatibility tables against observed systems', () => {
  const obs = observations();

  it('every observed pair names styles the tables know', () => {
    expect(obs.length).toBeGreaterThan(0);
    for (const o of obs) expect(o.value, `${o.system}: ${o.a}|${o.b}`).not.toBeUndefined();
  });

  it('flags a nested observation excluded by the atomic-level rule', () => {
    expect(suspects([{ ...obs[0]!, relation: 'nested', level: 'n/a', value: 0 }])).toHaveLength(1);
  });

  it('lists the observed pairs the table excludes (suspect cells, kept here until resolved)', () => {
    // Uber/Airbnb layers of services are a layering rule and Keystone is event-driven with a pipeline per stage
    // (author decision 2026-12-06), so no observed pair is excluded now.
    expect(suspects(obs).map((o) => `${o.relation}:${o.a}|${o.b}`)).toEqual([]);
  });
});
