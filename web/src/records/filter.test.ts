import { describe, expect, it } from 'vitest';
import type { Mapping, Relationship, Scenario } from '../api/types';
import { filterDependencies, filterMappings, filterScenarios, matches } from './filter';

const names = new Map([['C1', 'Lịch hẹn'], ['C2', 'Campaign Reporting'], ['C3', 'Notification']]);
const rel = (id: string, from: string, to: string, capability: string, basis: Relationship['basis'], reqs: string[]): Relationship =>
  ({ id, from, to, capability, basis, sourceRequirementIds: reqs, mode: 'sync', rationale: null });
const rels = [
  rel('REL1', 'C1', 'C3', 'Send a reminder', 'explicit', ['FR-01']),
  rel('REL2', 'C2', 'C1', 'Read appointments', 'inferred', ['FR-02', 'NFR-01']),
  rel('REL3', 'C2', 'C3', 'Report delivery', 'unknown', []),
];

describe('matches', () => {
  it('matches everything on an empty query', () => {
    expect(matches('  ', ['x'])).toBe(true);
  });
  it('needs every word in some field, ignoring case and accents', () => {
    expect(matches('lich HEN', ['Lịch hẹn'])).toBe(true);
    expect(matches('reminder fr-01', ['Send a reminder', 'FR-01'])).toBe(true);
    expect(matches('reminder fr-09', ['Send a reminder', 'FR-01'])).toBe(false);
  });
  it('skips missing fields', () => {
    expect(matches('a', [null, undefined, 'abc'])).toBe(true);
  });
});

describe('filterDependencies', () => {
  it('finds by component name or id, requirement id and capability', () => {
    expect(filterDependencies(rels, names, 'reporting').map((r) => r.id)).toEqual(['REL2', 'REL3']);
    expect(filterDependencies(rels, names, 'C3').map((r) => r.id)).toEqual(['REL1', 'REL3']);
    expect(filterDependencies(rels, names, 'nfr-01').map((r) => r.id)).toEqual(['REL2']);
    expect(filterDependencies(rels, names, 'delivery').map((r) => r.id)).toEqual(['REL3']);
  });
  it('narrows by basis', () => {
    expect(filterDependencies(rels, names, '', 'unknown').map((r) => r.id)).toEqual(['REL3']);
    expect(filterDependencies(rels, names, 'C2', 'inferred').map((r) => r.id)).toEqual(['REL2']);
    expect(filterDependencies(rels, names, '', 'all')).toHaveLength(3);
  });
});

describe('filterMappings and filterScenarios', () => {
  it('finds a mapping by its target requirement or component', () => {
    const maps = [
      { id: 'M1', target: { requirementId: 'FR-01', criterionIndex: 0 }, status: 'covered', componentIds: ['C1'], uncovered: null },
      { id: 'M2', target: { requirementId: 'FR-02', criterionIndex: null }, status: 'partial', componentIds: ['C3'], uncovered: 'retry policy' },
    ] as Mapping[];
    expect(filterMappings(maps, names, 'notification').map((m) => m.id)).toEqual(['M2']);
    expect(filterMappings(maps, names, 'fr-01').map((m) => m.id)).toEqual(['M1']);
    expect(filterMappings(maps, names, 'retry').map((m) => m.id)).toEqual(['M2']);
  });
  it('finds a scenario by name, component or source requirement', () => {
    const scenarios = [
      { id: 'S1', name: 'Book', kind: 'main', status: 'covered', walkthrough: 'C1 then C3', uncovered: null, componentIds: ['C1', 'C3'], sources: [{ requirementId: 'FR-01', criterionIndex: null }] },
      { id: 'S2', name: 'Report', kind: 'main', status: 'partial', walkthrough: 'C2', uncovered: null, componentIds: ['C2'], sources: [] },
    ] as unknown as Scenario[];
    expect(filterScenarios(scenarios, names, 'campaign').map((s) => s.id)).toEqual(['S2']);
    expect(filterScenarios(scenarios, names, 'FR-01').map((s) => s.id)).toEqual(['S1']);
  });
});
