// Tolerant fixes applied to one raw record before it is validated. Never
// throws, never mutates; anything it does not understand is passed on for the rules.

/** The one comparison of this step: ignores case and whitespace differences. */
export const fold = (text: string): string => text.trim().replace(/\s+/g, ' ').toLowerCase();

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

/** Folds case, spaces and hyphens: ' External-System ' -> 'external_system'. */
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

function finish(out: Record<string, unknown>, replaced: Record<string, string>): Record<string, unknown> {
  if (Object.keys(replaced).length > 0) out.replaced = replaced;
  return out;
}

/** Shallow copy without a raw `replaced` key (the key belongs to this module) and with string fields trimmed. */
function copy(raw: Record<string, unknown>, strings: readonly string[]): Record<string, unknown> {
  const { replaced: _raw, ...out } = raw;
  for (const field of strings) if (typeof out[field] === 'string') out[field] = (out[field] as string).trim();
  return out;
}

export function normalizeComponent(raw: unknown, operationIds: readonly string[]): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['name', 'purpose', 'boundaryRationale']);
  const replaced: Record<string, string> = {};
  if (out.boundaryRationale === undefined || out.boundaryRationale === null || out.boundaryRationale === '') out.boundaryRationale = null;
  out.operationIds = normalizeIds(out.operationIds, operationIds);
  foldEnum(out, 'kind', ['component', 'external_system'], 'component', replaced);
  return finish(out, replaced);
}

export interface KnownIds {
  componentIds: readonly string[];
  requirementIds: readonly string[];
}

export function normalizeResponsibility(raw: unknown, known: KnownIds): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['componentId', 'text']);
  const replaced: Record<string, string> = {};
  if (typeof out.componentId === 'string') out.componentId = canonical(out.componentId, known.componentIds);
  out.requirementIds = normalizeIds(out.requirementIds, known.requirementIds);
  foldEnum(out, 'basis', ['explicit', 'inferred', 'unknown'], 'unknown', replaced);
  return finish(out, replaced);
}

/** The `components` list of the parsed response, each normalized; null when it is not an array. */
export function normalizeComponents(data: Record<string, unknown> | undefined, operationIds: readonly string[]): unknown[] | null {
  return Array.isArray(data?.components) ? data.components.map((record) => normalizeComponent(record, operationIds)) : null;
}

/** The `responsibilities` list of the parsed response, each normalized; null when it is not an array. */
export function normalizeResponsibilities(data: Record<string, unknown> | undefined, known: KnownIds): unknown[] | null {
  return Array.isArray(data?.responsibilities) ? data.responsibilities.map((record) => normalizeResponsibility(record, known)) : null;
}
