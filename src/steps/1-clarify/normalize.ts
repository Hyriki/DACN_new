import { ClarificationKind, NeededBy } from '../../contracts/clarification.js';

// Tolerant fixes applied to one raw issue before it is validated. Never throws,
// never mutates; anything it does not understand is passed on for the rules.

const STRING_FIELDS = ['kind', 'summary', 'affects', 'question', 'neededBy'] as const;
const LETTERS = ['a', 'b', 'c'];

/** Case, spaces and hyphens are forgiven; any other string becomes 'unknown' (reported by STEP1-UNKNOWN-VALUE). */
function enumValue(value: unknown, options: readonly string[]): unknown {
  if (typeof value !== 'string') return value;
  const folded = value.toLowerCase().replace(/[\s-]+/g, '_');
  return options.includes(folded) ? folded : 'unknown';
}

/**
 * The position the LLM recommends, as a 0-based index: "1".."9", 1..9, "option 2" and "A".."C"
 * are understood. "none", null, nothing or anything else is null (reported by
 * STEP1-NO-RECOMMENDATION when the question has options).
 */
function recommendedIndex(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 ? value - 1 : null;
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  const digit = /^(?:option\s*)?([1-9])$/.exec(text);
  if (digit) return Number(digit[1]) - 1;
  const letter = LETTERS.indexOf(text);
  return letter === -1 ? null : letter;
}

/**
 * Trims the options, drops empty and repeated ones (case and spacing aside), and keeps
 * `recommended` pointing at the same option. A single string is one option; a missing list is
 * an empty one. Anything else is left for the rules to reject.
 */
function options(raw: unknown, recommended: number | null): { options: unknown; recommended: number | null } {
  const list = raw === undefined || raw === null ? [] : typeof raw === 'string' ? [raw] : raw;
  if (!Array.isArray(list) || list.some((o) => typeof o !== 'string')) return { options: list, recommended };
  const fold = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
  const kept: string[] = [];
  let index: number | null = null;
  (list as string[]).forEach((option, position) => {
    if (option.trim() === '') return;
    let at = kept.findIndex((k) => fold(k) === fold(option));
    if (at === -1) at = kept.push(option.trim()) - 1;
    if (position === recommended) index = at;
  });
  return { options: kept, recommended: index };
}

export function normalizeIssue(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const out: Record<string, unknown> = { ...raw };
  for (const field of STRING_FIELDS) {
    if (typeof out[field] === 'string') out[field] = out[field].trim();
  }
  if (out.question === '') out.question = null;
  out.kind = enumValue(out.kind, ClarificationKind.options);
  out.neededBy = enumValue(out.neededBy, NeededBy.options);
  if (Array.isArray(out.requirementIds)) {
    const trimmed = out.requirementIds.map((id) => (typeof id === 'string' ? id.trim() : id));
    out.requirementIds = trimmed.filter((id, index) => typeof id !== 'string' || trimmed.indexOf(id) === index);
  }
  Object.assign(out, options(out.options, recommendedIndex(out.recommended)));
  return out;
}

/** The `issues` list of the parsed response, each normalized; null when `issues` is not an array. */
export function normalizeIssues(data: Record<string, unknown> | undefined): unknown[] | null {
  return Array.isArray(data?.issues) ? data.issues.map(normalizeIssue) : null;
}
