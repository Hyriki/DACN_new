// Shared definitions and component boundary criteria for the step prompts.
// Text only: each step puts the entries it uses into its system prompt, so every
// step reads a concept the same way. Source: report 4.3; criteria marked
// "added" are not in the report (docs/adr/0001-component-boundary-criteria.md).

/** Where a step sits: what the model is for, and which step does what. */
export const PIPELINE_CONTEXT =
  'The model being built is the initial logical component model of a software system, drawn as a UML component diagram for review. The steps, in order: clarify the requirements; describe operations and workflows; propose components; map requirements to them; analyse dependencies and scenarios; analyse quality needs (architectural characteristics); restructure. Quality needs belong to the characteristics step. Technologies, deployment and runtime mechanisms are out of scope.';

export const TERMS = {
  question:
    'A question for the Solution Architect asks for one decision or one missing fact, in one sentence. Separate decisions are separate questions.',
  operation:
    'An operation is one business action that an actor or the system performs, with the business data it reads or changes and the business rules it preserves.',
  component:
    'A logical component carries one business capability, or one technical responsibility that a requirement calls for, together with the operations and responsibilities that belong to it. It is not a deployable service, a node, a database or a technology.',
  responsibility:
    'A responsibility is one obligation that a component carries out, stated in one short sentence: what it ensures or does. One obligation is one responsibility; two responsibilities never state the same obligation. A quality target (response time, load, availability) or a constraint on where or how the system runs is not a responsibility: it is a quality need.',
  dependency:
    'A dependency means that component `from` needs a capability that component `to` provides in order to carry out one of its responsibilities. Shared data, or two operations being adjacent steps of a workflow, does not by itself establish a dependency. Components that apply a shared policy or rule depend on the component that holds it; that component does not depend on them in order to act on their data.',
  basis:
    '`basis` says how a record is supported. `explicit`: a requirement, an acceptance criterion or an answer of the Solution Architect states this very obligation or fact, in its own or other words. `inferred`: a design reading of what they state, for example an obligation of a component holding a shared rule, derived from a rule stated elsewhere. `unknown`: it rests on an assumed answer, or the input does not say whether it holds, so the Solution Architect must clarify. A dependency is `explicit` only when the text names the exchange between the two parts itself; a dependency derived from a rule or an obligation (for example "a user sees only their own records") is `inferred`.',
  mode:
    "`mode` says whether `from` waits for `to`. `sync`: `from` needs `to`'s answer before its operation can finish (for example, an operation that must check a permission or an availability before it confirms). `async`: `from` hands work or a notice to `to` and goes on without waiting (for example, a notification, a report, later processing, or recording for audit afterwards). `unknown`: the requirements, acceptance criteria, business rules, workflow steps and answers do not show whether `from` waits. Choose `sync` or `async` only when they show it; otherwise `unknown`. The mode says nothing about technologies.",
  qualityNeed:
    'A quality need is an expectation on how well the system performs an action (performance, scalability, availability, security, privacy, data integrity, modifiability and so on), with the conditions it holds under. It is analysed per action in the characteristics step, not turned into a responsibility.',
  systemWide:
    'A requirement is system-wide when it constrains the system as a whole (a quality target, a load condition, where or how the system runs) rather than particular components.',
} as const;

export type Term = keyof typeof TERMS;

/** Title of the prompt section holding the answers the pipeline assumed (pipeline/answers.ts, docs/adr/0003). */
export const ASSUMED_ANSWERS_TITLE = 'Assumed answers (not confirmed by the Solution Architect)';

const ASSUMED_HOLDS = `The section \`${ASSUMED_ANSWERS_TITLE}\` holds answers the pipeline assumed because the Solution Architect has not answered yet.`;

/** How a step reads that section: `basis` for a step whose records carry a basis, `plain` for the others. */
export const ASSUMED_ANSWERS_RULE = {
  basis: `${ASSUMED_HOLDS} Build on them where needed, but a record that exists, or holds a detail, only because of an assumed answer has \`basis\` \`unknown\`, never \`explicit\`; cite the requirement the question was about.`,
  plain: `${ASSUMED_HOLDS} Build on them where needed, but do not treat them as stated by the Solution Architect.`,
} as const;

/** A "Definitions:" block holding the given terms, in the given order. */
export function definitions(...terms: Term[]): string {
  return ['Definitions:', ...terms.map((t) => `- ${TERMS[t]}`)].join('\n');
}

/**
 * When to keep operations together, separate them, or merge components.
 * Report 4.3.2 and 4.3.5, plus the added criteria of ADR 0001 (consistency,
 * too narrow, too broad).
 */
export const BOUNDARY_CRITERIA = `Component boundaries:
- Keep together operations that serve one business capability, read or change the same main data and preserve the same business rule.
- Keep together operations that one rule requires to stay consistent with each other at once; separating them would need coordination across a boundary.
- Shared data alone is not a reason to merge; it is a reason to look at how the parts coordinate.
- Separate operations of different business capabilities, or of different actors with different main data and no shared rule.
- When operations of several groups must obey the same check or rule that has logic or data of its own (for example which data belongs to which owner or organisation), give that rule one component of its own instead of repeating it in each group.
- A condition that only limits who may start an operation (for example that only administrators may configure) stays with the operations it limits; it is not a component of its own and creates no dependency.
- An obligation that applies to the data every component holds (for example deleting or retaining data after a period) is a responsibility of each component for its own data, not a component that reaches into all the others. A component may hold the shared policy (when and what), and the owners depend on it.
- A difference in quality needs that the input states (load growth, availability, security, change) may justify separating operations; it does not require it. The characteristics step judges it.
- Do not separate operations only because a component holds many of them, or as a matter of taste.
- Too narrow: a component with a single responsibility that serves exactly one other component and is not a shared rule, or two components that act together in every scenario, where every operation of one needs the other and both preserve the same rule. Such components belong together.
- Too broad: a component serving several actors with unrelated capabilities that share neither data nor rules. It should be split.`;
