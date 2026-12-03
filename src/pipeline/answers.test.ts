import { describe, expect, it } from 'vitest';
import type { ClarificationRecord } from '../contracts/clarification.js';
import { resolveAnswers } from './answers.js';

const issue = (id: string, o: Partial<ClarificationRecord> = {}): ClarificationRecord => ({
  id, kind: 'business_gap', requirementIds: ['R1'], summary: 's', affects: 'a', question: `Question ${id}?`,
  options: [`${id} first`, `${id} second`, `${id} third`], recommended: 1,
  neededBy: 'component_modelling', raisedBy: '1-clarify', status: 'open', answer: null, ...o,
});

describe('resolveAnswers', () => {
  it('assumes the recommended option of every question the Solution Architect did not answer, apart from the Solution Architect answers', () => {
    const { answered, assumedAnswers, assumed } = resolveAnswers([issue('I1'), issue('I2', { requirementIds: ['R2'], recommended: 0 })], []);
    expect([...assumed]).toEqual([['I1', 'I1 second'], ['I2', 'I2 first']]);
    expect(answered).toEqual([]);
    expect(assumedAnswers).toEqual([
      { question: 'Question I1?', requirementIds: ['R1'], answer: 'I1 second' },
      { question: 'Question I2?', requirementIds: ['R2'], answer: 'I2 first' },
    ]);
  });

  it("keeps the Solution Architect's answers alone in answered and assumes nothing for that question (same text up to case and spacing)", () => {
    const fromBa = [{ question: '  question   i1? ', requirementIds: ['R1'], answer: 'Mine' }];
    const { answered, assumedAnswers, assumed } = resolveAnswers([issue('I1'), issue('I2', { requirementIds: ['R2'] })], fromBa);
    expect([...assumed.keys()]).toEqual(['I2']);
    expect(answered).toEqual(fromBa);
    expect(assumedAnswers).toEqual([{ question: 'Question I2?', requirementIds: ['R2'], answer: 'I2 second' }]);
  });

  it('gives steps 2-7 no assumption for a question needed only later, but still records it as assumed', () => {
    const issues = [issue('I1', { neededBy: 'later' }), issue('I2', { requirementIds: ['R2'], neededBy: 'unknown' }), issue('I3', { requirementIds: ['R3'] })];
    const { answered, assumedAnswers, assumed } = resolveAnswers(issues, []);
    expect([...assumed]).toEqual([['I1', 'I1 second'], ['I2', 'I2 second'], ['I3', 'I3 second']]);
    expect(assumedAnswers.map((a) => a.question)).toEqual(['Question I2?', 'Question I3?']);
    expect(answered).toEqual([]);
  });

  it('assumes nothing without a recommendation, without options, or for an issue that asks nothing', () => {
    const issues = [
      issue('I1', { recommended: null }),
      issue('I2', { options: [], recommended: null }),
      issue('I3', { kind: 'design_alternative', question: null, options: [], recommended: null }),
      issue('I4', { recommended: 7 }),
    ];
    expect(resolveAnswers(issues, [])).toEqual({ answered: [], assumedAnswers: [], assumed: new Map() });
  });

  it('assumes nothing about a requirement the Solution Architect has spoken on in other words', () => {
    // An answer from a file of earlier answers: its question is none of step 1's, but it is about R2.
    const fromBa = [{ question: 'Ai được phép hủy lịch hẹn?', requirementIds: ['R2'], answer: 'Chỉ bệnh nhân.' }];
    const { answered, assumedAnswers, assumed } = resolveAnswers([issue('I1', { requirementIds: ['R2'] }), issue('I2', { requirementIds: ['R1', 'R2'] }), issue('I3', { requirementIds: ['R3'] })], fromBa);
    expect([...assumed.keys()]).toEqual(['I3']);
    expect(answered.map((a) => a.answer)).toEqual(['Chỉ bệnh nhân.']);
    expect(assumedAnswers.map((a) => a.answer)).toEqual(['I3 second']);
  });

  it('does not change what it was given', () => {
    const issues = Object.freeze([Object.freeze(issue('I1'))]);
    const fromBa = Object.freeze([Object.freeze({ question: 'Other?', requirementIds: ['R9'], answer: 'x' })]);
    expect(() => resolveAnswers(issues, fromBa)).not.toThrow();
  });
});
