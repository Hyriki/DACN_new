import { describe, expect, it } from 'vitest';
import { bySeverity, severityCounts } from './findings';

const list = [
  { severity: 'info', ruleId: 'A' },
  { severity: 'warning', ruleId: 'B' },
  { severity: 'info', ruleId: 'C' },
  { severity: 'blocking', ruleId: 'D' },
  { severity: 'warning', ruleId: 'E' },
] as const;

describe('bySeverity', () => {
  it('puts blocking before warning before info and keeps the order within each', () => {
    expect(bySeverity([...list]).map((f) => f.ruleId)).toEqual(['D', 'B', 'E', 'A', 'C']);
  });
  it('puts an unknown severity last', () => {
    expect(bySeverity([{ severity: 'odd' }, { severity: 'info' }] as { severity: never }[]).map((f) => f.severity)).toEqual(['info', 'odd']);
  });
});

describe('severityCounts', () => {
  it('counts each severity present, most severe first', () => {
    expect(severityCounts([...list])).toEqual([
      { severity: 'blocking', count: 1 },
      { severity: 'warning', count: 2 },
      { severity: 'info', count: 2 },
    ]);
    expect(severityCounts([])).toEqual([]);
  });
});
