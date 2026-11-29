import type { AnsweredClarification, ClarificationRecord, OpenQuestion } from '../contracts/clarification.js';
import type { ComponentModel } from '../contracts/model.js';
import type { BaQuestion } from '../contracts/restructure.js';

const key = (question: string) => question.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * What the BA has not answered when the model is drawn: the step 1 questions
 * without an answer of the same text (what the UI writes), then the questions
 * step 7 raised. A step 1 question also names the records resting on one of its
 * requirements, unless it is only needed later. Their `basis` is not touched:
 * it still says where the record comes from.
 */
export function openQuestions(issues: readonly ClarificationRecord[], answered: readonly AnsweredClarification[], model: ComponentModel, raised: readonly BaQuestion[]): OpenQuestion[] {
  const done = new Set(answered.map((a) => key(a.question)));
  const fromStep1 = issues.flatMap((issue): OpenQuestion[] => {
    if (issue.question === null || done.has(key(issue.question))) return [];
    const wanted = new Set(issue.neededBy === 'later' ? [] : issue.requirementIds);
    const rests = (record: { sourceRequirementIds: string[] }) => record.sourceRequirementIds.some((id) => wanted.has(id));
    return [{
      id: issue.id,
      requirementIds: issue.requirementIds,
      question: issue.question,
      neededBy: issue.neededBy,
      componentIds: model.components.filter((c) => c.responsibilities.some(rests)).map((c) => c.id),
      responsibilityIds: model.components.flatMap((c) => c.responsibilities.filter(rests).map((r) => r.id)),
      relationshipIds: model.relationships.filter(rests).map((r) => r.id),
    }];
  });
  const fromStep7 = raised.map((q, i): OpenQuestion => ({ id: `Q${i + 1}`, requirementIds: [], question: q.question, neededBy: 'unknown', componentIds: [], responsibilityIds: [], relationshipIds: [] }));
  return [...fromStep1, ...fromStep7];
}
