import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOUNDARY_CRITERIA, definitions, PIPELINE_CONTEXT, TERMS } from './glossary.js';

const prompt = (step: string) => readFileSync(new URL(`../steps/${step}/prompt.ts`, import.meta.url), 'utf8');

describe('contracts/glossary.ts', () => {
  it('definitions() lists the given terms in order under one heading', () => {
    expect(definitions('dependency', 'basis')).toBe(`Definitions:\n- ${TERMS.dependency}\n- ${TERMS.basis}`);
  });

  it('every entry is one paragraph without ids or business facts of a case', () => {
    for (const text of [PIPELINE_CONTEXT, ...Object.values(TERMS)]) {
      expect(text).not.toMatch(/\n/);
      expect(text).not.toMatch(/\b(R\d|C\d|OP\d|W\d)\b|slot|clinic|phòng khám/iu);
    }
    expect(BOUNDARY_CRITERIA).not.toMatch(/slot|clinic|phòng khám/iu);
  });

  it('the boundary criteria hold the report rules and the ADR 0001 additions', () => {
    for (const phrase of ['same main data', 'Shared data alone is not a reason', 'different actors', 'one component of its own', 'does not require it', 'as a matter of taste', 'consistent with each other at once', 'Too narrow:', 'Too broad:', 'logic or data of its own', 'only limits who may start an operation', 'each component for its own data']) {
      expect(BOUNDARY_CRITERIA).toContain(phrase);
    }
  });

  it('the steps that build or review components use the shared text', () => {
    for (const step of ['3-components', '5-interactions', '7-restructure']) expect(prompt(step)).toContain('BOUNDARY_CRITERIA');
    for (const step of ['3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure']) expect(prompt(step)).toContain('PIPELINE_CONTEXT');
    expect(prompt('1-clarify')).toContain('TERMS.question');
  });
});
