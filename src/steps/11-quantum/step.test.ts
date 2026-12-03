import { describe, expect, it } from 'vitest';
import type { Analysis, Preferences, QuantumProblem, Ranking } from './contract.js';
import { DEFAULT_PREFERENCES } from './contract.js';
import { candidateId, canonicalGroups, costDrivers, Fnv64, hardConstraints, isFeasible, rankPrefix, scoreBounds, vectorOf } from './costs.js';
import { Engine } from './engine.js';
import { signals } from './count.js';
import { normalizeProblem } from './normalize.js';
import { type Json, fixture, studioProfiles, toPrefs, toProblem, toSignals } from './parity-fixtures.js';
import { RULES } from './rules.js';
import { analyze, bestByCount, closure, combine, conflictWitnesses, tiedWithLeader, topOptions } from './solver.js';

// Parity with Quantum Studio (knowledge/quantum/parity/*.json, produced by Studio's own code at
// commit 30f8f19). Up to 8 components every field must match exactly, ids included. For the 10-component
// fixtures the gold is Studio's exhaustive algorithm run on all partitions (`exact_by_enumeration*`):
// vectors, groups and keys are compared, not ids (this port names partitions above 8 components `X-<hash>`).

const RANKINGS: Ranking[] = ['WEIGHTED', 'SYNC_FIRST', 'CHARACTERISTIC_FIRST'];

/** Every exhaustive analysis block in the fixtures: [name, architecture, preferences, analysis, best_with_count, count_signals]. */
const ANALYSES: [string, Json, Preferences, Json, Json | undefined, Json | undefined][] = [];
for (const name of ['ticket_example', 'ticket_example_custom_weights', 'ticket_unknown_create_route', 'clinic_all_sync_r3_perf',
  'clinic_e1_async_r3_perf', 'infeasible_transitive_abcde', 'infeasible_oc10_ticket']) {
  const f = fixture(name);
  ANALYSES.push([name, f.input.architecture, toPrefs(f.preferences), f.expected.analysis, f.expected.best_with_count_SYNC_FIRST, f.expected.count_signals]);
}
for (const name of ['count_chain4_all_sync_collapse', 'count_chain4_async1_guard', 'count_chain5_unknown1_async3', 'count_chain6_async13']) {
  const f = fixture(name);
  ANALYSES.push([name, f.input.architecture, toPrefs(f.preferences), f.expected.analysis, f.expected.best_with_count_SYNC_FIRST, f.expected.signals]);
}
{
  const f = fixture('clinic_round_flow');
  const prefs = toPrefs(f.preferences);
  ANALYSES.push(['clinic_round_flow import', f.expected.import.architecture, prefs, f.expected.import_analysis, undefined, undefined]);
  ANALYSES.push(['clinic_round_flow round 1', f.expected.round1_review.architecture, prefs, f.expected.round1_analysis, f.expected.round1_best_with_count, undefined]);
  ANALYSES.push(['clinic_round_flow round 2', f.expected.round2_review.architecture, prefs, f.expected.round2_analysis, undefined, undefined]);
}

const studioDriver = (d: Json) => ({ axis: d.axis, subject: d.subject, components: d.components, quanta: d.quanta, units: d.units });

describe.each(ANALYSES)('parity: %s', (_name, arch, prefs, gold, bestGold, signalsGold) => {
  const problem = toProblem(arch);

  it('builds the same profile labels and hard constraints', () => {
    for (const [id, labels] of Object.entries(gold.profiles as Record<string, Record<string, string[]>>)) {
      expect(studioProfiles(arch)[id]!.slice().sort()).toEqual(Object.keys(labels).sort());
    }
    expect(hardConstraints(problem)).toEqual(gold.hard_constraints.map((r: Json) => ({ kind: r.kind, index: r.index, components: r.components, basis: r.basis })));
  });

  it('enumerates the same feasible candidates (ids, groups, vectors, scores, drivers, score bounds)', () => {
    const a = analyze(problem, prefs, 'WEIGHTED');
    expect(a.enumerated).toBe(gold.enumerated);
    expect(a.feasibleCount).toBe(gold.feasible_count);
    expect(a.search.status).toBe(gold.status);
    expect(a.search.backend).toBe('EXHAUSTIVE');
    expect(a.feasible.map((c) => ({ id: c.id, groups: c.groups, k: c.k, vector: c.vector, score: c.score })))
      .toEqual(gold.feasible.map((c: Json) => ({ id: c.id, groups: c.groups, k: c.k, vector: c.vector, score: c.score })));
    expect(a.feasible.map((c) => c.drivers)).toEqual(gold.feasible.map((c: Json) => c.drivers.map(studioDriver)));
    expect(a.feasible.map((c) => scoreBounds(problem, c.groups, prefs))).toEqual(gold.feasible.map((c: Json) => ({
      lower: c.score_bounds.lower, upper: c.score_bounds.upper, unresolvedEdges: c.score_bounds.unresolved_edges, conditionalEdges: c.score_bounds.conditional_edges,
    })));
    expect(a.frontier.map((c) => c.id)).toEqual(gold.frontier_ids);
  });

  it.each(RANKINGS)('ranks the frontier the same way under %s', (ranking) => {
    expect(analyze(problem, prefs, ranking).ranked.map((c) => c.id)).toEqual(gold.ranked_ids[ranking]);
  });

  it('explains INFEASIBLE with the same conflict witnesses', () => {
    const a = analyze(problem, prefs);
    expect(a.conflicts).toEqual(gold.conflict_witnesses ?? []);
    if (gold.status === 'INFEASIBLE') {
      expect(a.findings.map((f) => f.ruleId)).toEqual(a.conflicts.map(() => RULES.INFEASIBLE));
      expect(a.findings.every((f) => f.severity === 'blocking')).toBe(true);
    }
  });

  it.runIf(bestGold)('finds the same best partition per k (SYNC_FIRST)', () => {
    const best = bestByCount(problem, prefs, 'SYNC_FIRST');
    for (const row of bestGold) {
      const { candidate, status } = best(row.k);
      expect(status).toBe(row.status);
      expect(candidate && { id: candidate.id, groups: candidate.groups, vector: candidate.vector, score: candidate.score })
        .toEqual(row.best && { id: row.best.id, groups: row.best.groups, vector: row.best.vector, score: row.best.score });
    }
  });

  it.runIf(signalsGold)('computes the same count signals', () => {
    expect(signals(problem)).toEqual(toSignals(signalsGold));
  });
});

describe('parity: step 6 pool with an LLM partition (clinic_round_flow round 1)', () => {
  const f = fixture('clinic_round_flow');
  const problem = toProblem(f.expected.round1_review.architecture);
  const prefs = toPrefs(f.preferences);
  const gold = f.expected.round1_hybrid;
  const names = Object.fromEntries(problem.components.map((c) => [c.id, c.name]));
  const payload = f.expected.round1_partition_run.proposals[0].payload;
  const combined = combine(problem, prefs, 'SYNC_FIRST', analyze(problem, prefs, 'SYNC_FIRST'),
    [{ id: 'LLM-01', groups: payload.groups, title: payload.title, rationale: payload.rationale, tradeoff: payload.tradeoff }]);

  it('merges the LLM partition into the solver pool as BOTH', () => {
    expect(combined.analysis.feasible.map((c) => c.id)).toEqual(gold.pool.map((c: Json) => c.id));
    expect(combined.analysis.frontier.map((c) => c.id)).toEqual(gold.frontier_ids);
    expect(combined.analysis.ranked.map((c) => c.id)).toEqual(gold.ranked_ids);
    expect(combined.origins).toEqual(Object.fromEntries(Object.entries(gold.origins as Record<string, Json>).map(([id, o]) => [id, {
      origin: o.origin, llmIds: o.llm_ids, ...(o.title !== undefined ? { title: o.title, rationale: o.rationale, tradeoff: o.tradeoff } : {}),
    }])));
    expect(combined.summary).toEqual({
      solverCandidates: gold.summary.solver_candidates, llmProposed: gold.summary.llm_proposed, llmValid: gold.summary.llm_valid,
      agreements: gold.summary.agreements, llmOnly: gold.summary.llm_only, llmAgreesWithLeader: gold.summary.llm_agrees_with_leader,
    });
    expect(tiedWithLeader(combined.analysis)).toBe(gold.tied_with_leader);
  });

  it('returns the same top-5 options', () => {
    expect(topOptions(combined.analysis, prefs, 'SYNC_FIRST', names, combined.origins)).toEqual(gold.options_limit5.map((o: Json) => ({
      rank: o.rank, id: o.id, origin: o.origin, pareto: o.pareto, groups: o.groups, groupNames: o.group_names, score: o.score,
      vector: { syncCross: o.vector.sync_cross, dataSplit: o.vector.data_split, asyncShared: o.vector.async_shared,
        characteristicSpread: o.vector.characteristic_spread, characteristicMix: o.vector.characteristic_mix },
      rationale: o.rationale, tradeoff: o.tradeoff,
    })));
  });

  it('drops an LLM partition that misses a component, with a finding', () => {
    const bad = combine(problem, prefs, 'SYNC_FIRST', analyze(problem, prefs), [{ id: 'LLM-02', groups: [['C1'], ['C2']], title: null, rationale: null, tradeoff: null }]);
    expect(bad.summary.llmValid).toBe(0);
    expect(bad.analysis.findings).toEqual([expect.objectContaining({ ruleId: RULES.PARTITION_DROPPED, recordId: 'LLM-02' })]);
  });
});

// ---------------------------------------------------------------- above 8 components

const keyOf = (c: { vector: readonly number[]; k: number }, prefs: Preferences, ranking: Ranking) => rankPrefix(c.vector, c.k, prefs, ranking);
const sortedJson = (items: unknown[]) => items.map((x) => JSON.stringify(x)).sort();

function expectExactBlocks(a: Analysis, gold: Json, problem: QuantumProblem, prefs: Preferences, ranking: Ranking, bestKey: string) {
  expect(a.search).toMatchObject({ backend: 'EXHAUSTIVE_BLOCKS', status: 'OPTIMAL', completeFeasibleSet: true, frontierScope: 'GLOBAL', optimalityProven: true });
  expect(a.feasibleCount).toBe(gold.feasible_count);
  expect(a.search.frontierTiesCapped).toBe(false);
  // the global frontier: same partitions with the same vectors (groups in canonical form)
  expect(sortedJson(a.frontier.map((c) => [canonicalGroups(c.groups), c.vector, c.score])))
    .toEqual(sortedJson(gold.frontier.map((c: Json) => [canonicalGroups(c.groups), c.vector, c.score])));
  // ranked: the same order of keys (ids only break ties among equal keys)
  const goldById = new Map(gold.frontier.map((c: Json) => [c.id, c]));
  const goldRanked = (gold.ranked_ids ?? gold.ranked_ids_SYNC_FIRST).map((id: string) => goldById.get(id));
  expect(a.ranked.map((c) => keyOf(c, prefs, ranking))).toEqual(goldRanked.map((c: Json) => keyOf(c, prefs, ranking)));
  // best per k: the same key and vector; the partition is feasible and really has that vector
  const best = bestByCount(problem, prefs, ranking);
  const rules = hardConstraints(problem);
  for (const [k, row] of Object.entries(gold[bestKey] as Record<string, Json>)) {
    const { candidate, status } = best(Number(k));
    expect(status).toBe('EXHAUSTIVE_OPTIMAL');
    expect(candidate!.vector).toEqual(row.vector);
    expect(candidate!.score).toBe(row.score);
    expect(candidate!.k).toBe(Number(k));
    expect(vectorOf(costDrivers(problem, candidate!.groups))).toEqual(row.vector);
    expect(isFeasible(rules, candidate!.groups)).toBe(true);
  }
}

describe('parity above 8 components: exact enumeration over must-link blocks', () => {
  it('chain10_async4: global frontier, ranking and best per k equal the exhaustive gold', () => {
    const f = fixture('chain10_async4_cpsat');
    const problem = toProblem(f.input.architecture);
    const prefs = toPrefs(f.preferences);
    const started = performance.now();
    const a = analyze(problem, prefs, 'SYNC_FIRST');
    const ms = performance.now() - started;
    expectExactBlocks(a, f.expected.exact_by_enumeration, problem, prefs, 'SYNC_FIRST', 'best_per_k_SYNC_FIRST');
    expect(a.ranked[0]!.groups).toEqual(canonicalGroups(f.expected.exact_by_enumeration.frontier[0].groups));
    console.log(`chain10 (B10 = ${a.enumerated} partitions): ${ms.toFixed(0)} ms (Studio enumeration ${f.expected.exact_by_enumeration.python_seconds} s)`);
  });

  it.each(RANKINGS)('ticket10_all_axes under %s: global frontier, ranking and best per k equal the exhaustive gold', (ranking) => {
    const f = fixture('ticket10_all_axes');
    const problem = toProblem(f.input.architecture);
    const prefs = toPrefs(f.preferences);
    const gold = f.expected[`exact_by_enumeration_${ranking}`];
    const a = analyze(problem, prefs, ranking);
    expect(a.search.blocks).toBe(9);
    expectExactBlocks(a, gold, problem, prefs, ranking, 'best_per_k');
    expect(signals(problem)).toEqual(toSignals(f.expected.count_signals));
  });

  it('keeps the top 5 by ranking key in the pool, so the top-5 options match the exhaustive order', () => {
    const f = fixture('ticket10_all_axes');
    const problem = toProblem(f.input.architecture);
    const prefs = toPrefs(f.preferences);
    const a = analyze(problem, prefs, 'WEIGHTED');
    const options = topOptions(a, prefs, 'WEIGHTED');
    expect(options).toHaveLength(5);
    expect(options.every((o) => o.pareto)).toBe(true);
    expect(options.map((o) => o.score)).toEqual(a.ranked.slice(0, 5).map((c) => c.score));
  });
});

describe('ids above 8 components', () => {
  it('FNV-1a 64 matches the reference value', () => {
    const h = new Fnv64();
    h.bytes(new TextEncoder().encode('a'));
    expect(h.hex()).toBe('af63dc4c8601ec8c');
  });

  it('the streaming id of the engine equals candidateId of the canonical groups', () => {
    const problem = toProblem(fixture('ticket10_all_axes').input.architecture);
    const { blocks } = closure(problem);
    const engine = new Engine(problem, blocks, []);
    for (const labels of [[0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 1, 0, 2, 1, 0, 3, 3, 2]]) {
      const groups = engine.groupsOf(labels);
      expect(engine.idOf(labels)).toBe(candidateId(groups));
      expect(groups).toEqual(canonicalGroups(groups));
    }
    expect(candidateId([['B', 'A'], ['C']])).toBe(candidateId([['C'], ['A', 'B']]));
  });
});

// ---------------------------------------------------------------- bounded search above the exact limit

const chain = (size: number, asyncs: number[] = []): QuantumProblem => {
  const ids = Array.from({ length: size }, (_, i) => `C${i + 1}`);
  return {
    components: ids.map((id) => ({ id, name: id })),
    edges: ids.slice(1).map((t, i) => ({ id: `E${i + 1}`, source: ids[i]!, target: t, mode: asyncs.includes(i) ? 'ASYNC' as const : 'SYNC' as const, weight: 1, localTransaction: false, basis: '' })),
    stores: [], keepApart: [], labels: {},
  };
};

describe('bounded search (above the exact block limit)', () => {
  it('reaches the exact optimum on ticket10 and proves it when the budget allows', () => {
    const f = fixture('ticket10_all_axes');
    const problem = toProblem(f.input.architecture);
    const prefs = toPrefs(f.preferences);
    for (const ranking of RANKINGS) {
      const a = analyze(problem, prefs, ranking, { exactBlockLimit: 0 });
      expect(a.search).toMatchObject({ backend: 'BOUNDED_SEARCH', status: 'OPTIMAL', optimalityProven: true, completeFeasibleSet: false, frontierScope: 'FOUND_POOL' });
      const gold = f.expected[`exact_by_enumeration_${ranking}`];
      const goldLeader = gold.frontier.find((c: Json) => c.id === gold.ranked_ids[0]);
      expect(keyOf(a.ranked[0]!, prefs, ranking)).toEqual(keyOf(goldLeader, prefs, ranking));
      const rules = hardConstraints(problem);
      expect(a.feasible.every((c) => isFeasible(rules, c.groups))).toBe(true);
      expect(a.findings).toEqual([]);
    }
  });

  it('respects the node budget: FEASIBLE, not proved, never INFEASIBLE, constraints kept', () => {
    const f = fixture('ticket10_all_axes');
    const problem = toProblem(f.input.architecture);
    const a = analyze(problem, DEFAULT_PREFERENCES, 'SYNC_FIRST', { exactBlockLimit: 0, budget: { nodes: 40, ms: 10_000 } });
    expect(a.search).toMatchObject({ backend: 'BOUNDED_SEARCH', status: 'FEASIBLE', optimalityProven: false, budgetExhausted: true });
    expect(a.search.nodes).toBeLessThanOrEqual(40 + 7);
    expect(a.ranked.length).toBeGreaterThan(0);
    expect(a.feasible.every((c) => isFeasible(hardConstraints(problem), c.groups))).toBe(true);
    expect(a.findings).toEqual([expect.objectContaining({ ruleId: RULES.NOT_PROVED, severity: 'warning' })]);
  });

  it('runs a 24-component problem (24 blocks) within its time budget and keeps every KEEP_APART pair', () => {
    const problem = chain(24, [5, 11, 17]);
    problem.keepApart = [{ left: 'C1', right: 'C24', basis: 'test' }, { left: 'C3', right: 'C4', basis: 'test' }];
    problem.labels = Object.fromEntries(problem.components.map((c, i) => [c.id, [`L${i % 3}`]]));
    problem.stores = [{ id: 'S1', name: 'S1', members: ['C2', 'C9', 'C15'], policy: 'SPLITTABLE', weight: 1, basis: '' }];
    const started = performance.now();
    const a = analyze(problem, DEFAULT_PREFERENCES, 'SYNC_FIRST', { budget: { nodes: 5_000_000, ms: 600 } });
    const ms = performance.now() - started;
    expect(a.search.backend).toBe('BOUNDED_SEARCH');
    expect(a.search.status).not.toBe('INFEASIBLE');
    expect(ms).toBeLessThan(2_000);
    for (const c of a.feasible) {
      const where = new Map(c.groups.flatMap((g, i) => g.map((id) => [id, i] as const)));
      expect(where.get('C1')).not.toBe(where.get('C24'));
      expect(where.get('C3')).not.toBe(where.get('C4'));
      expect(c.vector).toEqual(vectorOf(costDrivers(problem, c.groups)));
    }
    // C3|C4 must be cut (KEEP_APART on a SYNC edge): the leader cuts exactly that SYNC edge
    expect(a.ranked[0]!.vector[0]).toBe(1);
    console.log(`24 blocks bounded: ${ms.toFixed(0)} ms, ${a.search.nodes} nodes, status ${a.search.status}, pool ${a.feasible.length}`);
  });

  it('bestWithCount above the limit: optimal per k when the tree is small, budget-limited otherwise', () => {
    const problem = chain(10, [4]);
    const exact = bestByCount(problem, DEFAULT_PREFERENCES, 'SYNC_FIRST');
    const bounded = bestByCount(problem, DEFAULT_PREFERENCES, 'SYNC_FIRST', { exactBlockLimit: 0 });
    for (const k of [1, 2, 3, 5]) {
      const b = bounded(k);
      expect(b.status).toBe('SEARCH_OPTIMAL');
      expect(b.candidate!.vector).toEqual(exact(k).candidate!.vector);
      expect(b.candidate!.k).toBe(k);
    }
    expect(bounded(11).status).toBe('INFEASIBLE');
    const tight = bestByCount(chain(24), DEFAULT_PREFERENCES, 'SYNC_FIRST', { countBudget: { nodes: 10, ms: 1000 } })(12);
    expect(['SEARCH_FEASIBLE', 'NOT_FOUND_IN_BUDGET']).toContain(tight.status);
  });
});

describe('must-link closure', () => {
  it('reports INFEASIBLE above 8 components when a KEEP_APART pair is closed into one block, with the shortest chain', () => {
    const problem = chain(10);
    problem.edges[1]!.localTransaction = true; // C2–C3
    problem.stores = [{ id: 'DB', name: 'Shared DB', members: ['C1', 'C2'], policy: 'KEEP_SHARED', weight: 1, basis: 'one store' }];
    problem.keepApart = [{ left: 'C1', right: 'C3', basis: 'isolate' }, { left: 'C5', right: 'C9', basis: 'fine' }];
    const a = analyze(problem);
    expect(a.search).toMatchObject({ status: 'INFEASIBLE', infeasibilityProof: 'MUST_LINK_CLOSURE_CONFLICTS_WITH_KEEP_APART' });
    expect(a.ranked).toEqual([]);
    expect(a.conflicts).toEqual(conflictWitnesses(hardConstraints(problem)));
    expect(a.conflicts).toHaveLength(1);
    expect(a.conflicts[0]!.path.map((s) => `${s.from}-${s.to}:${s.rule.kind}`)).toEqual(['C1-C2:KEEP_SHARED', 'C2-C3:LOCAL_TRANSACTION']);
    expect(a.findings[0]).toMatchObject({ ruleId: RULES.INFEASIBLE, severity: 'blocking' });
    expect(a.findings[0]!.message).toBe('KEEP_APART #0 separates C1 and C3, but C1–C2 (KEEP_SHARED #0) and C2–C3 (LOCAL_TRANSACTION #1) force them together.');
    expect(bestByCount(problem)(2)).toEqual({ candidate: null, status: 'INFEASIBLE' });
  });

  it('groups must-link components into blocks in input order', () => {
    const problem = chain(5);
    problem.stores = [{ id: 'DB', name: 'DB', members: ['C4', 'C2'], policy: 'KEEP_SHARED', weight: 1, basis: '' }];
    expect(closure(problem)).toEqual({ blocks: [['C1'], ['C2', 'C4'], ['C3'], ['C5']], conflict: false });
  });
});

describe('problem clean-up', () => {
  it('drops records with bad references, each with a finding, and keeps the rest', () => {
    const { problem, findings } = normalizeProblem({
      components: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }, { id: 'A', name: 'again' }],
      edges: [
        { id: 'E1', source: 'A', target: 'B', mode: 'SYNC' },
        { id: 'E2', source: 'A', target: 'Z', mode: 'SYNC' },
        { id: 'E3', source: 'A', target: 'B', mode: 'ASYNC' },
        { id: 'E4', source: 'B', target: 'A', mode: 'ASYNC', localTransaction: true },
      ],
      stores: [{ id: 'S', name: 'S', members: ['A', 'Q'], policy: 'SPLITTABLE' }],
      keepApart: [{ left: 'A', right: 'A' }],
      labels: { A: ['x', 'x'], Z: ['y'] },
    });
    expect(problem.components.map((c) => c.id)).toEqual(['A', 'B']);
    expect(problem.edges.map((e) => [e.id, e.localTransaction])).toEqual([['E1', false], ['E4', false]]);
    expect(problem.stores[0]!.members).toEqual(['A']);
    expect(problem.keepApart).toEqual([]);
    expect(problem.labels).toEqual({ A: ['x'] });
    expect(findings).toHaveLength(7);
    expect(findings.every((f) => f.ruleId === RULES.PROBLEM_REFERENCE)).toBe(true);
  });
});

describe('timing', () => {
  it('enumerates B11 (678 570 partitions) exactly, well under the interactive limit', () => {
    const problem = chain(11, [2]);
    const started = performance.now();
    const a = analyze(problem, DEFAULT_PREFERENCES, 'SYNC_FIRST');
    const ms = performance.now() - started;
    expect(a.enumerated).toBe(678_570);
    expect(a.search.backend).toBe('EXHAUSTIVE_BLOCKS');
    expect(ms).toBeLessThan(5_000);
    console.log(`B11 exact over blocks: ${ms.toFixed(0)} ms (Studio enumeration 5.246 s)`);
  });
});
