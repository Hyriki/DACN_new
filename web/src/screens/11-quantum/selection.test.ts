import { describe, expect, it } from 'vitest';
import type { CountOption, GuardResult } from '../../api/types';
import { draftFrom, toGroups } from '../../ui';
import { AXES, axisRows, groupLines } from './axes';
import { guardPasses, initialSelection, sameGroups } from './selection';

const vector = { syncCross: 1, dataSplit: 0, asyncShared: 2, characteristicSpread: 3, characteristicMix: 4 };
const guard = (over: Partial<GuardResult> = {}): GuardResult => ({
  groups: [['C1'], ['C2', 'C3']], k: 2, checkedAt: 'x', digest: 'd', status: 'PASSED', blocking: [], warnings: [], baseOption: 'B', ...over,
});

describe('selection editor', () => {
  it('compares groups regardless of order', () => {
    expect(sameGroups([['C3', 'C2'], ['C1']], [['C1'], ['C2', 'C3']])).toBe(true);
    expect(sameGroups([['C1', 'C2'], ['C3']], [['C1'], ['C2', 'C3']])).toBe(false);
  });

  it('lets Confirm through only after a passing guard on the same groups', () => {
    expect(guardPasses(guard(), [['C3', 'C2'], ['C1']])).toBe(true);
    expect(guardPasses(guard({ status: 'PASSED_WITH_WARNINGS' }), [['C1'], ['C2', 'C3']])).toBe(true);
    expect(guardPasses(guard({ status: 'BLOCKED' }), [['C1'], ['C2', 'C3']])).toBe(false);
    expect(guardPasses(guard(), [['C1', 'C2', 'C3']])).toBe(false);
    expect(guardPasses(null, [['C1']])).toBe(false);
  });

  it('starts from the last guard, else option A, else the leader', () => {
    const a = { option: 'A', groups: [['C1', 'C2', 'C3']] } as CountOption;
    const leader = { id: 'P001', k: 1, groups: [['C1', 'C2', 'C3']], groupNames: [], score: 0, origin: 'SOLVER' as const };
    expect(initialSelection(guard(), [a], leader)).toEqual({ base: 'B', groups: [['C1'], ['C2', 'C3']] });
    expect(initialSelection(null, [a], leader)).toEqual({ base: 'A', groups: [['C1', 'C2', 'C3']] });
    expect(initialSelection(null, [], leader)).toEqual({ base: null, groups: [['C1', 'C2', 'C3']] });
  });

  it('turns the editor back into groups for the guard', () => {
    const ids = ['C1', 'C2', 'C3'];
    const draft = draftFrom(ids, [['C2', 'C3'], ['C1']]);
    expect(toGroups(draft, ids)).toEqual([['C2', 'C3'], ['C1']]);
  });
});

describe('axes', () => {
  it('labels the five axes in solver order with their weights', () => {
    expect(axisRows(vector).map((r) => [r.label, r.value])).toEqual([
      ['SYNC across boundary', 1], ['Data split', 0], ['ASYNC kept shared', 2], ['Characteristic spread', 3], ['Characteristic mix', 4],
    ]);
    expect(AXES.map((a) => a.weight)).toEqual([3, 6, 1, 2, 2]);
  });

  it('writes each quantum with component names', () => {
    expect(groupLines([['C1'], ['C2', 'C9']], new Map([['C1', 'Booking'], ['C2', 'Access']]))).toEqual(['Q1: Booking', 'Q2: Access, C9']);
  });
});
