import type { AnsweredClarification, ClarificationRecord, OpenQuestion } from '../contracts/clarification.js';
import type { ComponentModel } from '../contracts/model.js';
import type { BaQuestion } from '../contracts/restructure.js';
import { possiblyAnswered, questionKey } from './answers.js';

/**
 * What the Solution Architect has not answered when the model is drawn: the step 1 questions
 * without a Solution Architect answer of the same text (what the UI writes), then the questions
 * step 7 raised. A step 1 question the pipeline went on with by assuming its
 * recommended option (`assumed`, from answers.ts) is still open: it carries
 * that assumption. A step 1 question also names the records resting on one of
 * its requirements, unless it is only needed later. Their `basis` is not
 * touched: it still says where the record comes from. An answer worded
 * differently from every question does not close one; it is listed under
 * `possiblyAnswered` of the open questions sharing a requirement with it.
 */
export function openQuestions(
  issues: readonly ClarificationRecord[],
  fromBa: readonly AnsweredClarification[],
  model: ComponentModel,
  raised: readonly BaQuestion[],
  assumed: ReadonlyMap<string, string> = new Map(),
): OpenQuestion[] {
  const done = new Set(fromBa.map((a) => questionKey(a.question)));
  const maybe = possiblyAnswered(issues, fromBa);
  const fromStep1 = issues.flatMap((issue): OpenQuestion[] => {
    if (issue.question === null || done.has(questionKey(issue.question))) return [];
    const wanted = new Set(issue.neededBy === 'later' ? [] : issue.requirementIds);
    const rests = (record: { sourceRequirementIds: string[] }) => record.sourceRequirementIds.some((id) => wanted.has(id));
    return [{
      id: issue.id,
      requirementIds: issue.requirementIds,
      question: issue.question,
      assumedAnswer: assumed.get(issue.id) ?? null,
      possiblyAnswered: maybe.get(issue.id) ?? [],
      neededBy: issue.neededBy,
      componentIds: model.components.filter((c) => c.responsibilities.some(rests)).map((c) => c.id),
      responsibilityIds: model.components.flatMap((c) => c.responsibilities.filter(rests).map((r) => r.id)),
      relationshipIds: model.relationships.filter(rests).map((r) => r.id),
    }];
  });
  const fromStep7 = raised.map((q, i): OpenQuestion => ({ id: `Q${i + 1}`, requirementIds: [], question: q.question, assumedAnswer: null, possiblyAnswered: [], neededBy: 'unknown', componentIds: [], responsibilityIds: [], relationshipIds: [] }));
  return [...fromStep1, ...fromStep7];
}
