// Tolerant fixes applied to one raw record before it is validated. Never
// throws, never mutates; anything it does not understand is passed on for the rules.

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw);

/** Exact match first, then the first known id equal ignoring case, else the text itself. */
function canonical(text: string, known: readonly string[]): string {
  return known.find((k) => k === text) ?? known.find((k) => k.toLowerCase() === text.toLowerCase()) ?? text;
}

/** Missing/null -> []; one string -> [string]; lists: trim, known spelling, drop empty and repeated strings. Other types pass on. */
function normalizeIds(value: unknown, known: readonly string[]): unknown {
  if (value === undefined || value === null) return [];
  const list = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(list)) return value;
  const out: unknown[] = [];
  for (const member of list) {
    if (typeof member !== 'string') {
      out.push(member);
      continue;
    }
    const text = canonical(member.trim(), known);
    if (text !== '' && !out.includes(text)) out.push(text);
  }
  return out;
}

/** Folds case, spaces and hyphens: ' Not-Covered ' -> 'not_covered'. */
const enumValue = (text: string): string => text.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Folds an enum field; a value outside `allowed` becomes `fallback` and is recorded in `replaced`. */
function foldEnum(out: Record<string, unknown>, field: string, allowed: readonly string[], fallback: string, replaced: Record<string, string>): void {
  const value = out[field];
  if (typeof value !== 'string') return;
  const folded = enumValue(value);
  if (allowed.includes(folded)) {
    out[field] = folded;
  } else {
    out[field] = fallback;
    replaced[field] = value.trim();
  }
}

/** Shallow copy without a raw `replaced` key (the key belongs to this module) and with string fields trimmed. */
function copy(raw: Record<string, unknown>, strings: readonly string[]): Record<string, unknown> {
  const { replaced: _raw, ...out } = raw;
  for (const field of strings) if (typeof out[field] === 'string') out[field] = (out[field] as string).trim();
  return out;
}

export interface KnownIds {
  targetKeys: readonly string[];
  responsibilityIds: readonly string[];
}

export function normalizeMapping(raw: unknown, known: KnownIds): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['target', 'uncovered']);
  const replaced: Record<string, string> = {};
  if (typeof out.target === 'string') out.target = canonical(out.target, known.targetKeys);
  out.primaryResponsibilityIds = normalizeIds(out.primaryResponsibilityIds, known.responsibilityIds);
  out.supportingResponsibilityIds = normalizeIds(out.supportingResponsibilityIds, known.responsibilityIds);
  if (out.uncovered === undefined || out.uncovered === null || out.uncovered === '') out.uncovered = null;
  foldEnum(out, 'status', ['covered', 'partial', 'not_covered', 'system_wide'], 'unknown', replaced);
  if (Object.keys(replaced).length > 0) out.replaced = replaced;
  return out;
}

/** The `mappings` list of the parsed response, each normalized; null when it is not an array. */
export function normalizeMappings(data: Record<string, unknown> | undefined, known: KnownIds): unknown[] | null {
  return Array.isArray(data?.mappings) ? data.mappings.map((record) => normalizeMapping(record, known)) : null;
}
