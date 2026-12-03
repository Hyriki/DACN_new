import { DataPolicy, SYSTEM_ACTOR } from '../../contracts/workflows.js';

// Tolerant fixes applied to one raw record before it is validated. Never
// throws, never mutates; anything it does not understand is passed on for the rules.

/** The one comparison of this step: ignores case and whitespace differences. */
export const fold = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

const OPERATION_LISTS = ['actors', 'sources', 'reads', 'writes', 'rules'] as const;
const WORKFLOW_LISTS = ['operationIds', 'steps', 'conditions', 'exceptions', 'sources'] as const;

/** Missing/null -> []; one string -> [string]; arrays: trim, drop empty and repeated strings. Other types pass on. */
function normalizeList(value: unknown, map: (text: string) => string = (text) => text): unknown {
  if (value === undefined || value === null) return [];
  const list = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(list)) return value;
  const out: unknown[] = [];
  for (const member of list) {
    if (typeof member !== 'string') {
      out.push(member);
      continue;
    }
    const text = map(member.trim());
    if (text !== '' && !out.includes(text)) out.push(text);
  }
  return out;
}

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw);

/**
 * A basis outside the list becomes 'unknown' and the original value is kept in
 * `replaced.basis`, so the rules can tell it from an 'unknown' the LLM chose.
 * A `replaced` key in the raw record is dropped: the key belongs to this module.
 */
export function normalizeOperation(raw: unknown, actors: readonly string[]): unknown {
  if (!isRecord(raw)) return raw;
  const { replaced: _raw, ...out }: Record<string, unknown> = raw;
  if (typeof out.name === 'string') out.name = out.name.trim();
  const canonical = [...actors, SYSTEM_ACTOR];
  for (const field of OPERATION_LISTS) {
    out[field] = normalizeList(out[field], field === 'actors' ? (text) => canonical.find((a) => a === text) ?? canonical.find((a) => fold(a) === fold(text)) ?? text : undefined);
  }
  if (typeof out.basis === 'string') {
    const folded = out.basis.trim().toLowerCase();
    if (['explicit', 'inferred', 'unknown'].includes(folded)) {
      out.basis = folded;
    } else {
      out.replaced = { basis: out.basis.trim() };
      out.basis = 'unknown';
    }
  }
  return out;
}

export function normalizeWorkflow(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const out: Record<string, unknown> = { ...raw };
  if (typeof out.name === 'string') out.name = out.name.trim();
  for (const field of WORKFLOW_LISTS) out[field] = normalizeList(out[field]);
  return out;
}

/** The `operations` list of the parsed response, each normalized; null when it is not an array. */
export function normalizeOperations(data: Record<string, unknown> | undefined, actors: readonly string[]): unknown[] | null {
  return Array.isArray(data?.operations) ? data.operations.map((record) => normalizeOperation(record, actors)) : null;
}

/** The `workflows` list of the parsed response, each normalized; null when it is not an array. */
export function normalizeWorkflows(data: Record<string, unknown> | undefined): unknown[] | null {
  return Array.isArray(data?.workflows) ? data.workflows.map(normalizeWorkflow) : null;
}

/**
 * One data-policy record: the id gets the canonical spelling of a known data id (case and whitespace ignored),
 * the policy is folded ("Keep shared", "keep-shared" -> "keep_shared"), a missing or null reason becomes ''.
 * A policy outside the list becomes 'unknown' and the original is kept in `replaced.policy`, as for basis.
 */
export function normalizeDataPolicy(raw: unknown, dataIds: readonly string[]): unknown {
  if (!isRecord(raw)) return raw;
  const { replaced: _raw, ...out }: Record<string, unknown> = raw;
  if (typeof out.id === 'string') {
    const id = out.id.trim();
    out.id = dataIds.find((known) => fold(known) === fold(id)) ?? id;
  }
  if (out.reason === undefined || out.reason === null) out.reason = '';
  else if (typeof out.reason === 'string') out.reason = out.reason.trim();
  if (typeof out.policy === 'string') {
    const folded = fold(out.policy).replace(/[\s-]+/g, '_');
    const known = DataPolicy.options.find((value) => value === folded);
    if (known) {
      out.policy = known;
    } else {
      out.replaced = { policy: out.policy.trim() };
      out.policy = 'unknown';
    }
  }
  return out;
}

/** The `data` list of the parsed data-policy response, each normalized; null when it is not an array. */
export function normalizeDataPolicies(data: Record<string, unknown> | undefined, dataIds: readonly string[]): unknown[] | null {
  return Array.isArray(data?.data) ? data.data.map((record) => normalizeDataPolicy(record, dataIds)) : null;
}
