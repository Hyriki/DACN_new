import { describe, expect, it } from 'vitest';
import { buildQuantumHandoff, effectiveMapping, QUANTUM_HANDOFF_FORMAT } from './quantum-handoff';
import type { CharacteristicsOutput, InteractionsOutput, MappingOutput, Model, RestructureOutput, SystemInput } from '../../api/types';

const coverage = {
  targets: 0, mapped: 0, unmapped: 0, covered: 0, partial: 0, notCovered: 0,
  systemWide: 0, unknown: 0, criterionTargets: 0, criterionCovered: 0,
};

const artifacts = {
  input: { title: 'Tutor Support' } as SystemInput,
  workflows: { operations: [{ id: 'OP-01' }] },
  model: { revision: 0, stopped: 'complete', openIssueIds: [], components: [], relationships: [] } as Model,
  mapping: { mappings: [], unmapped: [], coverage } as MappingOutput,
  interactions: { relationships: [], scenarios: [], concerns: [] } as InteractionsOutput,
  characteristics: { characteristics: [], proposals: [] } as CharacteristicsOutput,
};

describe('DACN to Quantum handoff package', () => {
  it('keeps source artefacts and distinguishes fresh inference from cached or fixture output', () => {
    const cached = buildQuantumHandoff(artifacts, {
      caseId: 'tutor', runId: 'run-1', inferenceStatus: 'CACHE_OR_FIXTURE',
      reviewDecision: null, reviewComment: null, exportedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(cached.format).toBe(QUANTUM_HANDOFF_FORMAT);
    expect(cached.artifacts).toBe(artifacts);
    expect(cached.provenance.components).toBe('CACHE_OR_PREPARED_FIXTURE_ORIGIN_UNRESOLVED');
    expect(cached.source.review_decision).toBeNull();
  });

  it('records a fresh DACN inference request and a human review decision with separate provenance', () => {
    const fresh = buildQuantumHandoff(artifacts, {
      caseId: 'tutor', runId: 'run-2', inferenceStatus: 'FRESH_LLM_RUN',
      reviewDecision: 'accept', reviewComment: 'Reviewed the component model.', exportedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(fresh.provenance.components).toBe('LLM_PROPOSAL');
    expect(fresh.provenance.mapping).toBe('LLM_PROPOSAL');
    expect(fresh.provenance.review_decision).toBe('HUMAN_DECISION');
    expect(fresh.source.review_comment).toBe('Reviewed the component model.');
  });

  it('selects the mapping artefact for the displayed final revision', () => {
    const initial = artifacts.mapping;
    const revised = { ...artifacts.mapping, coverage: { ...coverage, mapped: 1 } };
    expect(effectiveMapping(0, initial, null)).toBe(initial);
    expect(effectiveMapping(1, initial, { mapping: revised } as RestructureOutput)).toBe(revised);
  });
});
