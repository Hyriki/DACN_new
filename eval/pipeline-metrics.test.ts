import { describe, expect, it } from 'vitest';
import {
  costMetrics, counts, coverageMetrics, deploymentMetrics, integrationMetrics, modelMetrics, type PipelineArtefacts, pipelineMetrics,
  quantumMetrics, questionMetrics, requirementMetrics, styleMetrics,
} from './pipeline-metrics.js';
import { toTable } from './pipeline-report.js';

const input = {
  functional_requirements: [
    { id: 'R1', acceptance_criteria: ['a', 'b'] },
    { id: 'R2', acceptance_criteria: ['c'] },
  ],
  non_functional_requirements: [{ id: 'N1', acceptance_criteria: ['d'] }],
  constraints: [{ id: 'K1' }],
};

const ac = (requirementId: string, criterionIndex: number, status: string, componentIds: string[]) =>
  ({ target: { requirementId, criterionIndex }, status, componentIds });

describe('pipeline metrics', () => {
  it('counts requirements and acceptance criteria', () => {
    expect(requirementMetrics(input)).toEqual({ fr: 2, nfr: 1, constraints: 1, acceptanceCriteria: 4 });
    expect(requirementMetrics(null)).toBeNull();
  });

  it('counts questions and checks them against the gold patterns', () => {
    const clarify = {
      issues: [
        { requirementIds: ['R2'], question: 'Ai được phép hủy lịch?', options: ['a', 'b', 'c'], recommended: 0, neededBy: 'component_modelling' },
        { requirementIds: ['R3'], question: 'Có 50 người dùng đồng thời không?', options: [], recommended: null, neededBy: 'later' },
        { requirementIds: ['R1'], question: null, neededBy: 'component_modelling' },
      ],
    };
    const gold = {
      mustRaise: [{ id: 'G1', requirementId: 'R2', questionPattern: 'ai.*hủy' }],
      alreadyInInput: [{ id: 'N1', requirementId: 'R3', questionPattern: '50' }],
    };
    expect(questionMetrics(clarify, gold)).toEqual({
      issues: 3, questions: 2, neededBy: { component_modelling: 1, later: 1 }, withThreeOptions: 1,
      gold: { mustRaiseHit: 1, mustRaise: 1, alreadyInInputAsked: 1 },
    });
    expect(questionMetrics(clarify)?.gold).toBeNull();
  });

  it('measures coverage of acceptance criteria and of whole requirements against the input', () => {
    const mapping = {
      mappings: [
        { target: { requirementId: 'R1', criterionIndex: null }, status: 'covered', componentIds: ['C1'] },
        ac('R1', 0, 'covered', ['C1']), ac('R1', 1, 'partial', ['C2']), ac('R2', 0, 'not_covered', []),
      ],
    };
    expect(coverageMetrics(mapping, input)).toEqual({
      criteria: { targets: 4, covered: 1, partial: 1, systemWide: 0, mapped: 2, coveredShare: 0.25, mappedShare: 0.5 },
      requirements: { targets: 4, covered: 1, partial: 0, systemWide: 0, mapped: 1, coveredShare: 0.25, mappedShare: 0.25 },
    });
  });

  it('finds relationships without a source requirement and the unknown share', () => {
    const model = {
      revision: 1, stopped: 'no_issues', openIssueIds: ['S1'], openQuestions: [{}, {}],
      components: [
        { kind: 'component', responsibilities: [{ basis: 'explicit' }, { basis: 'unknown' }] },
        { kind: 'external_system', responsibilities: [] },
      ],
      relationships: [
        { sourceRequirementIds: ['R1'], basis: 'explicit', mode: 'sync' },
        { sourceRequirementIds: [], basis: 'inferred', mode: 'async' },
      ],
    };
    expect(modelMetrics(model)).toMatchObject({
      components: 1, externalSystems: 1, responsibilities: 2, relationships: 2, unsupportedRelationships: 1, unsupportedShare: 0.5,
      unknownShare: 0.25, modes: { sync: 1, async: 1 }, revision: 1, stopped: 'no_issues', openIssues: 1, openQuestions: 2,
    });
  });

  it('reads the 4.5 round: frontier, LLM partitions, guard caps, confirmed selection', () => {
    const m = quantumMetrics({
      rounds: 1,
      proposal: { components: [{}, {}, {}], edges: [{}], stores: [] },
      analysis: { search: { status: 'COMPLETE' }, feasibleCount: 4, frontier: [{}, {}] },
      options: {
        leader: { k: 2 },
        partitions: { summary: { llmProposed: 3, llmValid: 2, agreements: ['X'], llmAgreesWithLeader: true } },
        count: { record: { proposals: [{ llmCount: 4, guardedCount: 3 }, { llmCount: 2, guardedCount: 2 }] } },
      },
      selection: { k: 2, option: 'A', guardStatus: 'PASSED' },
    });
    expect(m).toMatchObject({
      components: 3, edges: 1, stores: 0, searchStatus: 'COMPLETE', feasible: 4, frontier: 2,
      llmPartitions: { proposed: 3, valid: 2, agreeing: 1, agreesWithLeader: true }, countProposals: [4, 2], guardCapped: 1,
      confirmed: { k: 2, option: 'A', guard: 'PASSED' },
    });
  });

  it('summarises 4.6, 4.7 and 4.8', () => {
    expect(styleMetrics({ output: { state: 'RECOMMENDED', bundles: [{ l1: 'modular_monolith' }], cards: [{ required: true }, { required: false }] }, decisions: [{ decision: 'HUMAN_APPROVED', l1: 'modular_monolith' }] }))
      .toEqual({ state: 'RECOMMENDED', top: 'modular_monolith', requiredCards: 1, decision: { decision: 'HUMAN_APPROVED', l1: 'modular_monolith' } });
    expect(integrationMetrics({
      output: { connectors: [{ kind: 'call' }], reflexion: { convergent: ['a', 'b'], divergent: [], absent: ['c'] }, obligations: [{ status: 'assigned' }, { status: 'deployment' }, { status: 'unknown' }, { status: 'unassigned' }], provisional: false },
      findings: [{ family: 'quality', severity: 'warning' }, { family: 'quality', severity: 'info' }, { family: 'reflexion', severity: 'warning' }],
      decisions: [{ decision: 'HUMAN_APPROVED', provisional: true }],
    })).toMatchObject({
      connectors: 1, findingsByFamily: { quality: 2, reflexion: 1 }, reflexion: { convergent: 2, divergent: 0, absent: 1 }, obligations: 4, obligationCoverage: 0.5,
      decision: { decision: 'HUMAN_APPROVED', provisional: true },
    });
    expect(deploymentMetrics({
      state: { facts: [{ kind: 'runtime', basis: 'explicit' }, { kind: 'none', basis: 'unknown' }] },
      model: { nodes: [{ kind: 'container', basis: 'explicit' }, { kind: 'container', basis: 'inferred' }], artifacts: [{}], deployments: [{ basis: 'inferred' }], paths: [] },
      findings: [{ severity: 'warning', ruleId: 'STEP14-X' }],
      decisions: { decisions: [{ decision: 'HUMAN_APPROVED', provisional: false }] },
    })).toMatchObject({
      facts: 2, factKinds: { runtime: 1, none: 1 }, nodes: 2, artifacts: 1, paths: 0, findingsByRule: { 'warning:STEP14-X': 1 }, explicitNodes: 0.5, explicitDeployments: 0,
    });
    expect(deploymentMetrics({ state: null, model: null, findings: null, decisions: null })).toBeNull();
  });

  it('adds up cost per stage, with replayed calls', () => {
    const cost = costMetrics({
      summary: { rows: [
        { step: '1-clarify', calls: 1, prompt: 100, completion: 50, ms: 2000 },
        { step: '5-interactions@rev0', calls: 3, prompt: 300, completion: 30, ms: 3000 },
        { step: '8-render', calls: 0, prompt: 0, completion: 0, ms: 0 },
      ] },
      cachedRaw: ['5-interactions/rev-0/relationships/raw.json'],
      quantum: { rounds: 1, proposal: null, analysis: null, selection: null, options: { partitions: { usage: [{ attempts: 1, cached: true, usage: { promptTokens: 10, completionTokens: 5 }, latencyMs: 1000 }] }, count: null } },
      deployment: { state: { usage: { attempts: 2, cached: false, usage: { promptTokens: 20, completionTokens: 10 }, latencyMs: 4000 } }, model: null, findings: null, decisions: null },
    });
    expect(cost['4.2']).toEqual({ calls: 1, cached: 0, tokens: 150, seconds: 2 });
    expect(cost['4.3']).toEqual({ calls: 3, cached: 1, tokens: 330, seconds: 3 });
    expect(cost['4.5']).toEqual({ calls: 1, cached: 1, tokens: 15, seconds: 1 });
    expect(cost['4.8']).toEqual({ calls: 2, cached: 0, tokens: 30, seconds: 4 });
    expect(cost.total).toEqual({ calls: 7, cached: 2, tokens: 525, seconds: 10 });
  });

  it('builds a table with one column per run, also for a run that stopped early', () => {
    const empty: PipelineArtefacts = {
      caseName: 'x', runId: 'r1', summary: null, input, clarify: null, workflows: { data: [{ policy: 'keep_shared' }, {}] }, mapping: null, finalMapping: null, model: null,
      reviews: null, quantum: { rounds: 0, proposal: null, analysis: null, options: null, selection: null }, style: { output: null, decisions: null },
      integration: { output: null, findings: null, decisions: null }, deployment: { state: null, model: null, findings: null, decisions: null },
      carry: { outcomes: [{ stage: '4.5', ok: false, note: 'refused' }] }, cachedRaw: [],
    };
    const m = pipelineMetrics(empty);
    expect(m.dataPolicy).toEqual({ keep_shared: 1, unknown: 1 });
    const table = toTable([m, { ...m, caseName: 'y' }]);
    expect(table.split('\n')[0]).toBe('| | `x` | `y` |');
    expect(table).toContain('| Stages refused | 4.5 | 4.5 |');
    expect(counts([])).toEqual({});
  });
});
