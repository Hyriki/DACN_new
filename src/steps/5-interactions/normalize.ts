// Tolerant fixes applied to one raw record before it is validated. Never
// throws, never mutates; anything it does not understand is passed on for the rules.

import { NO_ID } from './contract.js';

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw);

/** Exact match first, then the first known id equal ignoring case, else the text itself. */
function canonical(text: string, known: readonly string[]): string {
  return known.find((k) => k === text) ?? known.find((k) => k.toLowerCase() === text.toLowerCase()) ?? text;
}

/** Missing/null -> []; one string -> [string]; lists: trim, known spelling, drop empty and repeated strings. Other types pass on. */
function normalizeList(value: unknown, known: readonly string[]): unknown {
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

/** Folds an enum field; a value outside `allowed` becomes 'unknown' and is recorded in `replaced`. */
function foldEnum(out: Record<string, unknown>, field: string, allowed: readonly string[], replaced: Record<string, string>): void {
  const value = out[field];
  if (typeof value !== 'string') return;
  const folded = enumValue(value);
  if (allowed.includes(folded)) {
    out[field] = folded;
  } else {
    out[field] = 'unknown';
    replaced[field] = value.trim();
  }
}

/** Shallow copy without a raw `replaced` key (the key belongs to this module) and with string fields trimmed. */
function copy(raw: Record<string, unknown>, strings: readonly string[]): Record<string, unknown> {
  const { replaced: _raw, ...out } = raw;
  for (const field of strings) if (typeof out[field] === 'string') out[field] = (out[field] as string).trim();
  return out;
}

/** Missing, null, '' and the string 'null' -> null. */
function nullable(out: Record<string, unknown>, field: string): void {
  const value = out[field];
  if (value === undefined || value === null || value === '' || (typeof value === 'string' && value.toLowerCase() === 'null')) out[field] = null;
}

const mark = (out: Record<string, unknown>, replaced: Record<string, string>) => {
  if (Object.keys(replaced).length > 0) out.replaced = replaced;
  return out;
};

const listOf = (data: Record<string, unknown> | undefined, field: string, each: (record: unknown) => unknown): unknown[] | null => {
  const value = data?.[field];
  return Array.isArray(value) ? value.map(each) : null;
};

export interface RelationshipIds {
  componentIds: readonly string[];
  operationIds: readonly string[];
  requirementIds: readonly string[];
}

export function normalizeRelationship(raw: unknown, known: RelationshipIds): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['capability', 'rationale']);
  const replaced: Record<string, string> = {};
  if (typeof out.from === 'string') out.from = canonical(out.from.trim(), known.componentIds);
  if (typeof out.to === 'string') out.to = canonical(out.to.trim(), known.componentIds);
  out.operationIds = normalizeList(out.operationIds, known.operationIds);
  out.requirementIds = normalizeList(out.requirementIds, known.requirementIds);
  nullable(out, 'rationale');
  foldEnum(out, 'basis', ['explicit', 'inferred', 'unknown'], replaced);
  // Missing or null: the input did not show whether the caller waits.
  if (out.mode === undefined || out.mode === null) out.mode = 'unknown';
  foldEnum(out, 'mode', ['sync', 'async', 'unknown'], replaced);
  return mark(out, replaced);
}

export const normalizeRelationships = (data: Record<string, unknown> | undefined, known: RelationshipIds) =>
  listOf(data, 'relationships', (r) => normalizeRelationship(r, known));

export interface ScenarioIds {
  workflowIds: readonly string[];
  sourceKeys: readonly string[];
  componentIds: readonly string[];
}

export function normalizeScenario(raw: unknown, known: ScenarioIds): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['name', 'workflowId', 'walkthrough', 'uncovered']);
  const replaced: Record<string, string> = {};
  nullable(out, 'workflowId');
  if (typeof out.workflowId === 'string' && out.workflowId.trim().toLowerCase() === NO_ID) out.workflowId = null;
  if (typeof out.workflowId === 'string') out.workflowId = canonical(out.workflowId, known.workflowIds);
  out.sources = normalizeList(out.sources, known.sourceKeys);
  out.componentIds = normalizeList(out.componentIds, known.componentIds);
  out.assumptions = normalizeList(out.assumptions, []);
  nullable(out, 'uncovered');
  foldEnum(out, 'kind', ['normal', 'exception'], replaced);
  foldEnum(out, 'status', ['covered', 'partial', 'not_covered'], replaced);
  return mark(out, replaced);
}

export const normalizeScenarios = (data: Record<string, unknown> | undefined, known: ScenarioIds) => listOf(data, 'scenarios', (r) => normalizeScenario(r, known));

export interface ConcernIds {
  componentIds: readonly string[];
  responsibilityIds: readonly string[];
  requirementIds: readonly string[];
}

export function normalizeConcern(raw: unknown, known: ConcernIds): unknown {
  if (!isRecord(raw)) return raw;
  const out = copy(raw, ['description']);
  const replaced: Record<string, string> = {};
  out.componentIds = normalizeList(out.componentIds, known.componentIds);
  out.responsibilityIds = normalizeList(out.responsibilityIds, known.responsibilityIds);
  out.requirementIds = normalizeList(out.requirementIds, known.requirementIds);
  foldEnum(out, 'kind', ['missing_responsibility', 'overlapping_responsibility', 'too_broad', 'too_narrow', 'missing_interaction'], replaced);
  return mark(out, replaced);
}

export const normalizeConcerns = (data: Record<string, unknown> | undefined, known: ConcernIds) => listOf(data, 'concerns', (r) => normalizeConcern(r, known));
