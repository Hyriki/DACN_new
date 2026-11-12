// Tolerant fixes applied to one raw issue before it is validated. Never throws,
// never mutates; anything it does not understand is passed on for the rules.

const STRING_FIELDS = ['kind', 'summary', 'affects', 'question', 'neededBy'] as const;

export function normalizeIssue(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const out: Record<string, unknown> = { ...raw };
  for (const field of STRING_FIELDS) {
    if (typeof out[field] === 'string') out[field] = out[field].trim();
  }
  if (out.question === '') out.question = null;
  if (Array.isArray(out.requirementIds)) {
    const trimmed = out.requirementIds.map((id) => (typeof id === 'string' ? id.trim() : id));
    out.requirementIds = trimmed.filter((id, index) => typeof id !== 'string' || trimmed.indexOf(id) === index);
  }
  return out;
}

/** The `issues` list of the parsed response, each normalized; null when `issues` is not an array. */
export function normalizeIssues(data: Record<string, unknown> | undefined): unknown[] | null {
  return Array.isArray(data?.issues) ? data.issues.map(normalizeIssue) : null;
}
