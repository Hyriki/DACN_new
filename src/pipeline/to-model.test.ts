import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ComponentModel } from '../contracts/model.js';
import { RestructureOutput } from '../contracts/restructure.js';
import { generate } from '../steps/8-render/generate.js';
import { toComponentModel } from './to-model.js';

const gold = RestructureOutput.parse(JSON.parse(readFileSync(new URL('../../cases/clinic/gold/7-restructure.json', import.meta.url), 'utf8')).output);

describe('toComponentModel', () => {
  it('turns the step 7 model into a model the render contract accepts, keeping every record', () => {
    const model = toComponentModel(gold.model);
    expect(ComponentModel.safeParse(model).success).toBe(true);
    expect(model.components.map((c) => c.id)).toEqual(gold.model.components.map((c) => c.id));
    expect(model.relationships.map((r) => r.id)).toEqual(gold.model.relationships.map((r) => r.id));
  });

  it('draws every component and relationship without schema findings', () => {
    const { displayed, findings } = generate(toComponentModel(gold.model), { title: 'clinic' });
    expect(findings.filter((f) => f.ruleId === 'STEP8-SCHEMA')).toEqual([]);
    expect(displayed.componentIds).toEqual(gold.model.components.map((c) => c.id));
    expect(displayed.relationshipIds).toEqual(gold.model.relationships.map((r) => r.id));
  });

  it('does not mutate its argument', () => {
    const before = JSON.stringify(gold.model);
    toComponentModel(gold.model);
    expect(JSON.stringify(gold.model)).toBe(before);
  });
});
