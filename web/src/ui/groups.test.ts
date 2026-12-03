import { describe, expect, it } from 'vitest';
import { addQuantum, assign, draftFrom, emptyQuanta, removeQuantum, toGroups } from './groups';

describe('group by hand', () => {
  const ids = ['C1', 'C2', 'C3', 'C4'];
  it('starts from existing groups; a component in none goes to quantum 1', () => {
    expect(draftFrom(ids, [['C2'], ['C3', 'C1']])).toEqual({ k: 2, of: { C1: 2, C2: 1, C3: 2, C4: 1 } });
    expect(draftFrom(ids, null)).toEqual({ k: 1, of: { C1: 1, C2: 1, C3: 1, C4: 1 } });
  });
  it('sends the quanta in order with components in model order, dropping empty quanta', () => {
    let d = addQuantum(addQuantum(draftFrom(ids, null)));
    d = assign(assign(d, 'C3', 3), 'C1', 3);
    expect(emptyQuanta(d, ids)).toEqual([2]);
    expect(toGroups(d, ids)).toEqual([['C2', 'C4'], ['C1', 'C3']]);
  });
  it('removes a quantum: its components join the one before, later numbers move down', () => {
    const d = { k: 3, of: { C1: 1, C2: 2, C3: 3, C4: 3 } };
    expect(removeQuantum(d, 2)).toEqual({ k: 2, of: { C1: 1, C2: 1, C3: 2, C4: 2 } });
    expect(removeQuantum(d, 1)).toEqual({ k: 2, of: { C1: 1, C2: 1, C3: 2, C4: 2 } });
    expect(removeQuantum({ k: 1, of: { C1: 1 } }, 1)).toEqual({ k: 1, of: { C1: 1 } });
  });
});
