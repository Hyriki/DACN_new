import type { Requirement, SystemInput } from '../api/types';

// Structured Solution Architect requirements as the UI reads them.

/**
 * Reads a candidate input defensively: it may be a dropped file that step 0 has not accepted,
 * so nothing about its shape is taken for granted. Null when it is not an object at all.
 */
export function asInput(raw: unknown): SystemInput | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const prefs = o.design_preferences as { metric_priorities?: unknown } | undefined;
  return {
    title: typeof o.title === 'string' ? o.title : '(untitled)',
    ...(typeof o.context === 'string' ? { context: o.context } : {}),
    actors: Array.isArray(o.actors) ? o.actors.map(String) : [],
    functional_requirements: requirements(o.functional_requirements),
    non_functional_requirements: requirements(o.non_functional_requirements),
    constraints: requirements(o.constraints),
    design_preferences: { metric_priorities: Array.isArray(prefs?.metric_priorities) ? prefs.metric_priorities.map(String) : [] },
  };
}

function requirements(value: unknown): Requirement[] {
  const items = (Array.isArray(value) ? value : []).filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null);
  return items.map((r) => ({
    id: String(r.id ?? '?'),
    ...(typeof r.title === 'string' ? { title: r.title } : {}),
    text: typeof r.text === 'string' ? r.text : '',
    priority: typeof r.priority === 'string' ? r.priority : null,
    acceptance_criteria: Array.isArray(r.acceptance_criteria) ? r.acceptance_criteria.map(String) : [],
  }));
}

export const countRequirements = (input: SystemInput) =>
  input.functional_requirements.length + input.non_functional_requirements.length + input.constraints.length;
