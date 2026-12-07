import type { Basis, Mapping, Relationship, Scenario } from '../api/types';

// The text filter of the record tables. Every word typed must appear in one of the record's
// fields (ids, component names, requirement ids, capability or scenario text), case and accents
// ignored, so "C3 FR-01" narrows to C3's records sourced from FR-01x.

type Field = string | null | undefined;

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** True when every word of `query` is in some field; an empty query matches everything. */
export function matches(query: string, fields: Field[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fields.filter((f): f is string => !!f).map(fold);
  return words.every((w) => hay.some((f) => f.includes(w)));
}

const named = (ids: string[], names: Map<string, string>) => ids.flatMap((id) => [id, names.get(id)]);

export type BasisFilter = Basis | 'all';

export function filterDependencies(relationships: Relationship[], names: Map<string, string>, query: string, basis: BasisFilter = 'all'): Relationship[] {
  return relationships.filter((r) => (basis === 'all' || r.basis === basis)
    && matches(query, [r.id, ...named([r.from, r.to], names), r.capability, r.mode, ...r.sourceRequirementIds]));
}

export function filterMappings(mappings: Mapping[], names: Map<string, string>, query: string): Mapping[] {
  return mappings.filter((m) => matches(query, [m.target.requirementId, m.status, ...named(m.componentIds, names), m.uncovered]));
}

export function filterScenarios(scenarios: Scenario[], names: Map<string, string>, query: string): Scenario[] {
  return scenarios.filter((s) => matches(query, [
    s.id, s.name, s.kind, s.status, s.walkthrough, s.uncovered, ...named(s.componentIds, names), ...s.sources.map((x) => x.requirementId),
  ]));
}
