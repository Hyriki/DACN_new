import { describe, expect, it } from 'vitest';
import type { ClarificationRecord } from '../contracts/clarification.js';
import type { ComponentModel } from '../contracts/model.js';
import { openQuestions } from './open-questions.js';

const issue = (id: string, o: Partial<ClarificationRecord> = {}): ClarificationRecord => ({
  id, kind: 'business_gap', requirementIds: ['R1'], summary: 's', affects: 'a', question: `Question ${id}?`,
  options: ['first', 'second', 'third'], recommended: 0,
  neededBy: 'component_modelling', raisedBy: '1-clarify', status: 'open', answer: null, ...o,
});
const resp = (id: string, sourceRequirementIds: string[]) => ({ id, text: 't', sourceRequirementIds, basis: 'explicit' as const });
const comp = (id: string, ...responsibilities: ReturnType<typeof resp>[]) => ({ id, name: id, kind: 'component' as const, purpose: 'p', responsibilities, boundaryRationale: null });
const model: ComponentModel = {
  components: [comp('C1', resp('C1.R1', ['R1']), resp('C1.R2', ['R2'])), comp('C2', resp('C2.R1', ['R2']))],
  relationships: [{ id: 'REL1', from: 'C2', to: 'C1', capability: 'c', sourceRequirementIds: ['R1'], basis: 'inferred', mode: 'unknown', rationale: null }],
};

describe('openQuestions', () => {
  it('lists an unanswered question with the records resting on its requirements', () => {
    expect(openQuestions([issue('I1')], [], model, [])).toEqual([
      { id: 'I1', requirementIds: ['R1'], question: 'Question I1?', assumedAnswer: null, possiblyAnswered: [], neededBy: 'component_modelling', componentIds: ['C1'], responsibilityIds: ['C1.R1'], relationshipIds: ['REL1'] },
    ]);
  });

  it('keeps a question open when its answer was only assumed, and carries the assumption', () => {
    const [q, other] = openQuestions([issue('I1'), issue('I2')], [], model, [], new Map([['I1', 'first']]));
    expect(q).toMatchObject({ id: 'I1', assumedAnswer: 'first', componentIds: ['C1'] });
    expect(other).toMatchObject({ id: 'I2', assumedAnswer: null });
  });

  it('leaves out answered questions (same text up to case and spacing) and issues that ask nothing', () => {
    const answered = [{ question: '  question   i1? ', requirementIds: ['R1'], answer: 'yes' }];
    expect(openQuestions([issue('I1'), issue('I2', { question: null, kind: 'design_alternative' })], answered, model, [])).toEqual([]);
  });

  it('keeps a question open beside an answer worded differently on its requirements, naming that answer', () => {
    const answered = [{ question: 'Who may cancel?', requirementIds: ['R2'], answer: 'Only the patient.' }];
    const [q, other] = openQuestions([issue('I1', { requirementIds: ['R2'] }), issue('I2')], answered, model, []);
    expect(q).toMatchObject({ id: 'I1', possiblyAnswered: ['Only the patient.'], componentIds: ['C1', 'C2'] });
    expect(other).toMatchObject({ id: 'I2', possiblyAnswered: [] });
  });

  it('keeps a question needed later, without affected records', () => {
    const [q] = openQuestions([issue('I1', { neededBy: 'later' })], [], model, []);
    expect(q).toMatchObject({ id: 'I1', componentIds: [], responsibilityIds: [], relationshipIds: [] });
  });

  it('adds the questions step 7 raised as Q1, Q2, ...', () => {
    const [q] = openQuestions([], [], model, [{ issueId: 'S3', issueText: 'gap', question: 'What then?' }]);
    expect(q).toEqual({ id: 'Q1', requirementIds: [], question: 'What then?', assumedAnswer: null, possiblyAnswered: [], neededBy: 'unknown', componentIds: [], responsibilityIds: [], relationshipIds: [] });
  });
});
