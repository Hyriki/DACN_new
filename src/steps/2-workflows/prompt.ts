import type { AnsweredClarification } from '../../contracts/clarification.js';
import type { Constraint, Requirement, SystemInput } from '../../contracts/input.js';
import type { ChatMessage } from '../../llm/structured.js';
import { type KeptOperation, sourceKey } from './contract.js';

// Text only: no checks, no decisions.

const OPERATIONS_SYSTEM = `You analyse structured business-analyst (BA) requirements before any software component is designed. In this step you describe the business operations the requirements call for: who performs each operation, the business data it reads or changes, and the business rules it must preserve. You do not design anything: no components, no database schemas, no transactions, no technologies, no deployment.

The user message holds the whole input, the questions the BA has already answered, and a final list \`Requirements to describe now\`. Return the operations those listed requirements call for; use the rest of the input as context. Do not repeat an operation listed under \`Operations already described\`.

Rules:
- Describe only behaviour supported by the input and the answered questions; treat the answers as part of the input.
- Do not invent business facts, actors, data, rules, conditions, exceptions or limits; when the input does not say something, leave it out.
- \`name\`: a short verb phrase for one business operation.
- \`actors\`: who performs the operation, chosen from the given list. Leave it empty when the input does not say who performs it. Use \`system\` only for behaviour the system starts by itself; do not create an external actor for it, and do not use \`system\` for an operation an actor starts.
- \`reads\`: the business data the operation reads or checks; \`writes\`: the business data it creates or changes. Name data in the words of the requirements, one short noun phrase each, and use the same name for the same data in every operation. This is logical data, not tables or fields.
- \`rules\`: the business rules the operation must preserve, one short sentence each, taken from the requirements, their acceptance criteria and the answers.
- \`sources\`: every requirement and acceptance criterion the operation rests on; a requirement is cited by its id, an acceptance criterion by the key shown in brackets in front of it.
- \`basis\`: \`explicit\` only when the input or an answer states, in words, the operation, who performs it, and its data and rules. If you decided any of these yourself, use \`inferred\`. In particular, when you fill \`actors\` although no requirement or answer says who performs the operation, \`basis\` is \`inferred\`.
- An operation is something an actor or the system does in the business domain. A requirement that only states a quality target (response time, load), where the system runs, or what must never happen (for example that data must not leave an environment) is not an operation: return no operation for it, and do not turn it into an operation such as protecting, keeping or ensuring something. When it restricts an operation you describe, add it to that operation's \`rules\` and \`sources\` instead.
- Write \`name\`, \`reads\`, \`writes\` and \`rules\` in the language the requirement texts are written in. Do not translate and do not switch to another language.
- An empty list is a valid answer.

Answer with JSON only, following the given schema.`;

const WORKFLOWS_SYSTEM = `You analyse structured BA requirements before any software component is designed. The business operations are already described and listed in the user message with their ids. In this step you describe the workflows that connect them. A workflow is a light description: the operations it uses in order, its steps, its conditions and its exceptions, each as short text. You do not design anything: no components, no database schemas, no transactions, no technologies, no deployment.

Rules:
- Describe only behaviour supported by the input and the answered questions; treat the answers as part of the input.
- Do not invent business facts, actors, data, rules, conditions, exceptions or limits; leave \`conditions\` or \`exceptions\` empty when the input gives none.
- \`name\`: a short name for the workflow.
- \`operationIds\`: the operations of the workflow in the order they happen, chosen from the given ids; do not describe new operations.
- \`steps\`: the steps in order, one short sentence each.
- \`conditions\`: what must hold for the workflow or a step to go ahead.
- \`exceptions\`: what happens when a condition does not hold or a step cannot complete.
- \`sources\`: every requirement and acceptance criterion the workflow rests on (requirement id, or the key in brackets in front of a criterion).
- Put every listed operation into a workflow when the input supports one.
- Write \`name\`, \`steps\`, \`conditions\` and \`exceptions\` in the language the requirement texts and the operation names are written in. Do not translate and do not switch to another language.
- An empty list is a valid answer.

Answer with JSON only, following the given schema.`;

const NOT_PROVIDED = '(not provided)';

function optionalLines(fields: Record<string, string | null | undefined>, indent: string): string[] {
  return Object.entries(fields)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${indent}${key}: ${value}`);
}

function requirementBlock(r: Requirement | Constraint): string {
  return [
    `[${r.id}]${r.title ? ` ${r.title}` : ''}`,
    `  text: ${r.text}`,
    `  priority: ${r.priority ?? NOT_PROVIDED}`,
    ...optionalLines({ group: r.group, ...(r.details ?? {}) }, '  '),
    r.acceptance_criteria.length === 0 ? `  acceptance criteria: ${NOT_PROVIDED}` : '  acceptance criteria:',
    ...r.acceptance_criteria.map((criterion, index) => `    [${sourceKey(r.id, index)}] ${criterion}`),
  ].join('\n');
}

function section(title: string, body: string[]): string {
  return `## ${title}\n${body.length === 0 ? '(none)' : body.join('\n')}`;
}

/** The whole input and the answers, as Markdown sections. */
function inputSections(input: SystemInput, answered: readonly AnsweredClarification[]): string[] {
  const sections = [
    `# ${input.title}`,
    section('Context', [input.context]),
    section('Actors', input.actors.map((actor) => `- ${actor}`)),
    section('Functional requirements', input.functional_requirements.map(requirementBlock)),
    section('Non-functional requirements', input.non_functional_requirements.map(requirementBlock)),
    section('Constraints', input.constraints.map(requirementBlock)),
    section('Operating conditions', Object.entries(input.operating_conditions).map(([key, value]) => `- ${key}: ${value ?? NOT_PROVIDED}`)),
  ];
  const details = optionalLines(input.project_details ?? {}, '- ');
  if (details.length > 0) sections.push(section('Project details', details));
  if (answered.length > 0) {
    sections.push(
      section(
        'Questions already answered by the BA',
        answered.map((a, index) => `${index + 1}. [${a.requirementIds.join(', ')}] Question: ${a.question}\n   Answer: ${a.answer}`),
      ),
    );
  }
  return sections;
}

export function buildOperationsMessages(input: SystemInput, answered: readonly AnsweredClarification[], batch: readonly string[], kept: readonly KeptOperation[]): ChatMessage[] {
  const sections = inputSections(input, answered);
  if (kept.length > 0) sections.push(section('Operations already described', kept.map((k) => `- ${k.id}: ${k.name}`)));
  sections.push(section('Requirements to describe now', batch.map((id) => `- ${id}`)));
  return [
    { role: 'system', content: OPERATIONS_SYSTEM },
    { role: 'user', content: sections.join('\n\n') },
  ];
}

export function buildWorkflowsMessages(input: SystemInput, answered: readonly AnsweredClarification[], kept: readonly KeptOperation[]): ChatMessage[] {
  const list = (items: readonly string[]) => (items.length === 0 ? NOT_PROVIDED : items.join('; '));
  const sections = inputSections(input, answered);
  sections.push(
    section(
      'Operations',
      kept.map((k) =>
        [`[${k.id}] ${k.name}`, `  actors: ${list(k.actors)}`, `  sources: ${list(k.sources)}`, `  reads: ${list(k.reads)}`, `  writes: ${list(k.writes)}`, `  rules: ${list(k.rules)}`].join('\n'),
      ),
    ),
  );
  // Last, so it is the freshest instruction: the system prompt's language rule alone was ignored on mama-crm.
  if (kept[0]) sections.push(section('Output language', [`Write every name, step, condition and exception in the same language as the operation names above (the first one is "${kept[0].name}"). Do not translate.`]));
  return [
    { role: 'system', content: WORKFLOWS_SYSTEM },
    { role: 'user', content: sections.join('\n\n') },
  ];
}
