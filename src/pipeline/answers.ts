import type { AnsweredClarification, ClarificationRecord } from '../contracts/clarification.js';

// Which answers steps 2-7 work with. A question of step 1 the Solution Architect did not answer is not left
// blank: the pipeline goes on with the option step 1 recommended, as an assumption. Steps 2-7
// get the Solution Architect's answers and the assumed ones apart, so a record resting only on an assumption is
// not stated as explicit. An assumption is never recorded as a Solution Architect answer; the question stays
// open on the model with the assumed answer beside it (open-questions.ts, docs/adr/0003).

/** Two questions are the same when they differ only in case and spacing (the UI sends the issue's own text). */
export const questionKey = (question: string) => question.trim().toLowerCase().replace(/\s+/g, ' ');

export interface ResolvedAnswers {
  /** The Solution Architect's own answers, as they are. */
  answered: AnsweredClarification[];
  /**
   * The assumed answers steps 2-7 are given, in issue order. Questions needed only `later`
   * (deployment sizing and the like) are left out: their assumed answer is an invented fact
   * with no use in component modelling.
   */
  assumedAnswers: AnsweredClarification[];
  /** Issue id → the recommended option the pipeline assumed for it, for every assumed question (later ones too). */
  assumed: Map<string, string>;
}

/**
 * `issues` are step 1's; `fromBa` is what the Solution Architect answered (the UI's answers of the run, or a
 * file of earlier answers). Nothing is assumed for a question
 * - the Solution Architect answered,
 * - without a recommended option,
 * - or about a requirement the Solution Architect has already spoken on in an answer worded differently from
 *   any question: that answer may well be the answer to this one.
 */
export function resolveAnswers(issues: readonly ClarificationRecord[], fromBa: readonly AnsweredClarification[]): ResolvedAnswers {
  const asked = issues.filter((i): i is ClarificationRecord & { question: string } => i.question !== null);
  const askedKeys = new Set(asked.map((i) => questionKey(i.question)));
  const answeredKeys = new Set(fromBa.map((a) => questionKey(a.question)));
  const spokenOn = new Set(fromBa.filter((a) => !askedKeys.has(questionKey(a.question))).flatMap((a) => a.requirementIds));

  const assumed = new Map<string, string>();
  const assumedAnswers: AnsweredClarification[] = [];
  for (const issue of asked) {
    const option = issue.recommended === null ? undefined : issue.options[issue.recommended];
    if (option === undefined || answeredKeys.has(questionKey(issue.question))) continue;
    if (issue.requirementIds.some((id) => spokenOn.has(id))) continue;
    assumed.set(issue.id, option);
    if (issue.neededBy !== 'later') assumedAnswers.push({ question: issue.question, requirementIds: issue.requirementIds, answer: option });
  }
  return { answered: [...fromBa], assumedAnswers, assumed };
}
