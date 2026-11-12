import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toProviderSchema } from '../src/llm/schema.js';
import { agreement, agreementMatrix, buildClassifyTask, CATEGORIES, summarizeClassification } from './classify-task.js';

const mama = JSON.parse(readFileSync(new URL('../cases/mama-crm/input.json', import.meta.url), 'utf8'));

describe('eval classify task', () => {
  it('builds a task over every requirement id of the case', () => {
    const task = buildClassifyTask(mama);
    expect(task.ids).toHaveLength(51);
    expect(new Set(task.ids).size).toBe(51);
    const schema = toProviderSchema(task.schema) as any;
    expect(schema.properties.items.items.properties.id.enum).toEqual(task.ids);
    expect(schema.properties.items.items.properties.category.enum).toEqual([...CATEGORIES]);
    expect(task.messages.map((m) => m.role)).toEqual(['system', 'user']);
    for (const id of task.ids) expect(task.messages[1]!.content).toContain(`${id}: `);
  });

  it('counts records, missing, repeated and unknown ids; first label wins', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const summary = summarizeClassification(ids, {
      items: [
        { id: 'a', category: 'data' },
        { id: 'b', category: 'process' },
        { id: 'a', category: 'integration' },
        { id: 'zzz', category: 'data' },
        { id: 'd', category: 'nonsense' },
        'junk',
      ],
    });
    expect(summary).toEqual({
      records: 6,
      missingIds: ['c'],
      repeatedIds: ['a'],
      idsOutsideEnum: ['zzz'],
      labels: { a: 'data', b: 'process', d: 'nonsense' },
    });
    expect(summarizeClassification(ids, undefined)).toEqual({ records: 0, missingIds: ids, repeatedIds: [], idsOutsideEnum: [], labels: {} });
    expect(summarizeClassification(ids, { items: 'no' }).records).toBe(0);
  });

  it('agreement is the share of all ids given the same label by both runs', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const x = { a: 'data', b: 'process', c: 'data', d: 'integration' };
    const y = { a: 'data', b: 'data', c: 'data' };
    expect(agreement(ids, x, x)).toBe(1);
    expect(agreement(ids, x, y)).toBe(0.5);
    // An id missing from both runs is not an agreement.
    expect(agreement(ids, y, y)).toBe(0.75);
    expect(agreementMatrix(ids, [x, y])).toEqual([
      [1, 0.5],
      [0.5, 0.75],
    ]);
  });
});
