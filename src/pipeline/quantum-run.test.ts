import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CountRecord, LlmPartition } from '../steps/11-quantum/contract.js';
import { signals } from '../steps/11-quantum/count.js';
import type { QuantumContext, SurfacesContext } from '../steps/11-quantum/step.js';
import { MemoryRunStore } from '../store/memory-run-store.js';
import { runOf, type RunHandle } from '../store/run-store.js';
import { buildProposal, ISO_OF_QUALITY, problemOf } from './quantum-proposal.js';
import {
  checkPartition, confirmedQuantum, confirmPartition, MAX_ROUNDS, QuantumBadRequest, QuantumLlmFailed, QuantumRefused, quantumStatus,
  recordRound, runCount, runPartitions, runSurfaces, startNextRound, type QuantumDeps,
} from './quantum-run.js';

const gold = (name: string) => JSON.parse(readFileSync(new URL(`../../cases/clinic/gold/${name}.json`, import.meta.url), 'utf8'));
const input = JSON.parse(readFileSync(new URL('../../cases/clinic/input.json', import.meta.url), 'utf8'));
const NOW = new Date('2026-12-03T00:00:00.000Z');
const WHO = { actor: 'reviewer', rationale: 'Checked against the requirements.' };

/** A clinic run at revision 0 from the gold fixtures: C1 and C3 hold operations, C2 holds none. */
async function clinicRun(accepted = true): Promise<RunHandle> {
  const run = runOf(new MemoryRunStore(), 'clinic', 'r1');
  await run.ensure();
  await run.writeJson('0-input/output.json', input);
  await run.writeJson('2-workflows/output.json', gold('2-workflows').analysis);
  await run.writeJson('3-components/output.json', gold('3-components').output);
  await run.writeJson('4-mapping/output.json', gold('4-mapping').output);
  await run.writeJson('6-characteristics/rev-0/output.json', gold('6-characteristics').output);
  await run.writeJson('model.json', { revision: 0, stopped: 'no_issues', openIssueIds: [], ...gold('model') });
  if (accepted) await run.writeJson('9-review/reviews.json', { reviews: [{ id: 'V1', revision: 0, decision: 'accept', comment: 'ok', reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }] });
  return run;
}

/** Fakes of the two LLM calls that record what they were given and write one artefact each. */
function fakes(partitions: LlmPartition[] = [], record: CountRecord | null = null) {
  const seen: { partitions: QuantumContext[]; counts: (QuantumContext & { leaderCount: number })[]; surfaces: SurfacesContext[]; dirs: string[]; useCache: (boolean | undefined)[] } =
    { partitions: [], counts: [], surfaces: [], dirs: [], useCache: [] };
  const deps: QuantumDeps = {
    proposePartitions: async (ctx, options) => {
      seen.partitions.push(ctx);
      seen.dirs.push(options.artefactDir);
      seen.useCache.push(options.useCache);
      writeFileSync(join(options.artefactDir, 'raw.json'), JSON.stringify({ call: 'partitions' }));
      return { proposals: partitions, findings: [], usage: [{ name: 'focus-1', ok: true, usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10, reasoningTokens: null, cachedTokens: null }, latencyMs: 1, attempts: 1, cached: false }] };
    },
    proposeCounts: async (ctx, options) => {
      seen.counts.push(ctx);
      seen.dirs.push(options.artefactDir);
      writeFileSync(join(options.artefactDir, 'raw.json'), JSON.stringify({ call: 'count' }));
      return { record, findings: [], usage: [] };
    },
    proposeSurfaces: async (ctx, options) => {
      seen.surfaces.push(ctx);
      writeFileSync(join(options.artefactDir, 'raw.json'), JSON.stringify({ call: 'surfaces' }));
      return { record: { interfaces: [], stores: [], undescribedStores: ['D1'] }, findings: [], usage: [] };
    },
  };
  return { deps, seen };
}

describe('stage 4.5 proposal from DACN (ADR 0006 point 2)', () => {
  it('takes components, relationship modes, data stores, labels and requirements from the revision', async () => {
    const p = await buildProposal(await clinicRun(), 0);
    expect(p.components.map((c) => c.id)).toEqual(['C1', 'C2', 'C3']);
    expect(p.edges.map((e) => [e.id, e.source, e.target, e.mode])).toEqual([
      ['REL1', 'C3', 'C2', 'SYNC'], ['REL2', 'C1', 'C2', 'SYNC'], ['REL3', 'C3', 'C1', 'UNKNOWN'],
    ]);
    expect(p.stores.map((s) => [s.id, s.members, s.proposedPolicy, s.keepShared])).toEqual([
      ['D1', ['C1'], 'KEEP_SHARED', false], ['D2', ['C1'], 'KEEP_SHARED', false], ['D3', ['C1'], 'SPLITTABLE', false],
      ['D4', ['C3'], 'SPLITTABLE', false], ['D5', ['C3'], 'SPLITTABLE', false],
    ]);
    // Only architectural characteristics: CH1 data_integrity on C1, CH3 security on C1 and C3.
    expect(p.labels.map((l) => [l.characteristicId, l.iso, l.componentIds, l.apply])).toEqual([
      ['CH1', 'Security', ['C1'], true], ['CH3', 'Security', ['C1', 'C3'], true],
    ]);
    expect(p.requirements.map((r) => r.kind)).toContain('FR');
    expect(p.requirements.find((r) => r.id === 'R1')).toMatchObject({ kind: 'FR', componentIds: ['C1'] });
    expect(p.notes).toEqual([]);
    const problem = problemOf(p);
    expect(problem.labels).toEqual({ C1: ['Security · CH1', 'Security · CH3'], C3: ['Security · CH3'] });
    expect(problem.stores!.every((s) => s.policy === 'SPLITTABLE')).toBe(true);
  });

  it('leaves out external systems, and reads a known mode without a source requirement as UNKNOWN', async () => {
    const run = await clinicRun();
    const model = gold('model');
    model.components.push({ id: 'X1', name: 'Email', kind: 'external_system', purpose: 'Sends mail.', responsibilities: [], boundaryRationale: null });
    model.relationships.push({ id: 'REL4', from: 'C1', to: 'X1', capability: 'send', sourceRequirementIds: ['R1'], basis: 'explicit', mode: 'async', rationale: null });
    model.relationships[1].sourceRequirementIds = [];
    await run.writeJson('model.json', { revision: 0, ...model });
    const p = await buildProposal(run, 0);
    expect(p.components.map((c) => c.id)).toEqual(['C1', 'C2', 'C3']);
    expect(p.externalSystems).toEqual([{ id: 'X1', name: 'Email' }]);
    expect(p.edges.find((e) => e.id === 'REL2')).toMatchObject({ dacnMode: 'sync', mode: 'UNKNOWN' });
    expect(p.edges.some((e) => e.id === 'REL4')).toBe(false);
    expect(p.notes).toEqual([expect.stringContaining('REL4 C1→X1 involves an external system')]);
  });

  it('maps every step 6 quality to ISO/IEC 25010, other and unknown to none', () => {
    expect(ISO_OF_QUALITY).toMatchObject({ performance: 'Performance efficiency', scalability: 'Flexibility', reliability: 'Reliability', auditability: 'Security', interoperability: 'Compatibility', other: null, unknown: null });
  });
});

describe('stage 4.5 rounds on a run', () => {
  it('works only on an accepted revision', async () => {
    const run = await clinicRun(false);
    await expect(recordRound(run, WHO, NOW)).rejects.toThrow(QuantumRefused);
    expect(await quantumStatus(run)).toMatchObject({ revision: 0, accepted: false, proposal: null, reason: expect.stringContaining('accept') });
  });

  it('records a round: confirmed keep_shared stores become hard rules, the solver runs, the round cannot be recorded twice', async () => {
    const run = await clinicRun();
    const before = await quantumStatus(run);
    expect(before).toMatchObject({ accepted: true, currentRound: 1, rounds: [{ round: 1, review: null, analysis: null }], selection: null });
    expect(before.proposal?.edges).toHaveLength(3);

    await expect(recordRound(run, { ...WHO, modes: { REL9: 'SYNC' } })).rejects.toThrow(QuantumBadRequest);
    await expect(recordRound(run, { ...WHO, keepShared: { D3: true } })).rejects.toThrow(/only a keep_shared data item/);
    await expect(recordRound(run, { ...WHO, labels: [{ characteristicId: 'CH1', iso: null, componentIds: ['C1'], apply: true }] })).rejects.toThrow(/without an ISO/);
    await expect(recordRound(run, { ...WHO, keepApart: [{ left: 'C1', right: 'C1', basis: '' }] })).rejects.toThrow(/two different/);

    const status = await recordRound(run, { ...WHO, keepShared: { D1: true }, modes: { REL3: 'ASYNC' } }, NOW);
    const problem = (await run.json('11-quantum/rev-0/round-1/problem.json')).problem;
    expect(problem.stores.find((s: { id: string }) => s.id === 'D1').policy).toBe('KEEP_SHARED');
    expect(problem.stores.find((s: { id: string }) => s.id === 'D2').policy).toBe('SPLITTABLE');
    expect(problem.edges.find((e: { id: string }) => e.id === 'REL3').mode).toBe('ASYNC');
    expect(await run.json('11-quantum/rev-0/proposal.json')).toMatchObject({ revision: 0 });
    expect(await run.json('11-quantum/rev-0/rounds.json')).toEqual({ rounds: [{ round: 1, startedAt: NOW.toISOString(), feedback: null }] });
    const round = status.rounds[0]!;
    expect(round.analysis).toMatchObject({ search: { backend: 'EXHAUSTIVE', status: 'OPTIMAL' }, enumerated: 5 });
    expect(round.options?.top.length).toBeGreaterThan(0);
    expect(round.options?.leader).toMatchObject({ groups: expect.any(Array), k: expect.any(Number) });
    expect(round.options?.top[0]?.groupNames[0]?.[0]).not.toMatch(/^C\d$/);
    await expect(recordRound(run, WHO)).rejects.toThrow(/already recorded/);
  });

  it('explains an INFEASIBLE round by its conflict and refuses the LLM calls on it', async () => {
    // D1 read by OP3 too: a confirmed KEEP_SHARED store joins C1 and C3, which a KEEP_APART pair separates.
    const run = await clinicRun();
    const workflows = gold('2-workflows').analysis;
    workflows.data[0].readBy = ['OP1', 'OP3'];
    await run.writeJson('2-workflows/output.json', workflows);
    const infeasible = await recordRound(run, { ...WHO, keepShared: { D1: true }, keepApart: [{ left: 'C1', right: 'C3', basis: 'regulation' }] });
    const analysis = infeasible.rounds[0]!.analysis!;
    expect(analysis.search.status).toBe('INFEASIBLE');
    expect(analysis.conflicts[0]?.text).toContain('C1');
    expect(infeasible.rounds[0]!.options?.leader).toBeNull();
    await expect(runPartitions(run, { deps: fakes().deps })).rejects.toThrow(/No partition satisfies/);
    await expect(runCount(run, { deps: fakes().deps })).rejects.toThrow(/No partition satisfies/);
  });

  it('adds LLM partitions once per round and stores the call artefacts under the round', async () => {
    const run = await clinicRun();
    await expect(runPartitions(run, { deps: fakes().deps })).rejects.toThrow(/not been recorded/);
    await recordRound(run, WHO);
    const { deps, seen } = fakes([{ id: 'LLM-01', groups: [['C1'], ['C2', 'C3']], title: 't', rationale: 'r', tradeoff: 'x', evidenceIds: [] }]);
    const status = await runPartitions(run, { deps, useCache: false }, NOW);
    expect(seen.useCache).toEqual([false]);
    expect(seen.partitions[0]).toMatchObject({ ranking: 'SYNC_FIRST', previousRound: null, requirements: expect.any(Array) });
    expect(seen.partitions[0]!.problem.components).toHaveLength(3);
    expect(await run.json('11-quantum/rev-0/round-1/partitions/raw.json')).toEqual({ call: 'partitions' });
    expect(status.rounds[0]!.partitions?.summary).toMatchObject({ llmProposed: 1, llmValid: 1 });
    const options = status.rounds[0]!.options!;
    const llm = [...options.top, ...options.rejected].find((o) => o.origin !== 'SOLVER')!;
    expect(llm.acceptability).toBeDefined();
    expect(options.top.every((o) => o.acceptability!.acceptable) || options.acceptance!.acceptable === 0).toBe(true);
    await expect(runPartitions(run, { deps })).rejects.toThrow(/already proposed/);
  });

  it('describes the leader the reviewer sees: ties, LLM agreement and the count option come from the revised ranking', async () => {
    // C1 Security and C3 Reliability joined by REL3 (UNKNOWN); REL1 and REL2 ASYNC. Studio's leader is every component
    // alone (cutting REL3 is free on its five axes); with the tax the leader keeps C1 and C3 together.
    const labels = [
      { characteristicId: 'CH1', iso: 'Security' as const, componentIds: ['C1'], apply: true },
      { characteristicId: 'CH3', iso: 'Reliability' as const, componentIds: ['C3'], apply: true },
    ];
    const review = { ...WHO, modes: { REL1: 'ASYNC' as const, REL2: 'ASYNC' as const }, labels };
    const proposal = (groups: string[][]): LlmPartition => ({ id: 'LLM-01', groups, title: 't', rationale: 'r', tradeoff: 'x', evidenceIds: [] });
    const run = await clinicRun();
    const recorded = (await recordRound(run, review, NOW)).rounds[0]!.options!;
    expect(recorded.leader!.groups).toEqual([['C1', 'C3'], ['C2']]);
    expect(recorded.acceptance).toEqual({ acceptable: 5, candidates: 5, scope: 'ALL' });
    const studio = (await runPartitions(run, { deps: fakes([proposal([['C1'], ['C2'], ['C3']])]).deps }, NOW)).rounds[0]!;
    expect(studio.options!.leader!.groups).toEqual([['C1', 'C3'], ['C2']]);
    expect(studio.partitions!.summary).toMatchObject({ llmValid: 1, llmAgreesWithLeader: false });

    const other = await clinicRun();
    await recordRound(other, review, NOW);
    const agreed = (await runPartitions(other, { deps: fakes([proposal([['C1', 'C3'], ['C2']])]).deps }, NOW)).rounds[0]!;
    expect(agreed.options!.leader).toMatchObject({ groups: [['C1', 'C3'], ['C2']], origin: 'BOTH' });
    expect(agreed.partitions!.summary.llmAgreesWithLeader).toBe(true);
    const problem = (await other.json('11-quantum/rev-0/round-1/problem.json')).problem;
    const counted = (await runCount(other, { deps: fakes([], { proposals: [], signals: signals(problem) }).deps }, NOW)).rounds[0]!;
    expect(counted.count!.options.find((o) => o.sources.includes('Solver: step 6 leading partition'))?.groups).toEqual([['C1', 'C3'], ['C2']]);

    // No labels: {C1, C3} {C2} and every component alone cost the same on the five axes, so Studio counts a tie of two;
    // only the second cuts REL3, so the leader shown stands alone.
    const plain = await clinicRun();
    const off = labels.map((l) => ({ ...l, apply: false }));
    const untied = (await recordRound(plain, { ...review, labels: off }, NOW)).rounds[0]!.options!;
    expect(untied.leader!.groups).toEqual([['C1', 'C3'], ['C2']]);
    expect(untied.tiedWithLeader).toBe(1);
    // Every edge UNKNOWN and no labels: no partition differs from another except by the tax.
    const even = await clinicRun();
    const tied = (await recordRound(even, { ...WHO, modes: { REL1: 'UNKNOWN', REL2: 'UNKNOWN' }, labels: off }, NOW)).rounds[0]!.options!;
    expect(tied.leader!.groups).toEqual([['C1', 'C2', 'C3']]);
    expect(tied.tiedWithLeader).toBe(1);
  });

  it('describes interfaces and stores once per round, with the actors and component purposes', async () => {
    const run = await clinicRun();
    await recordRound(run, WHO);
    const { deps, seen } = fakes();
    const status = await runSurfaces(run, { deps }, NOW);
    expect(status.rounds[0]!.surfaces).toMatchObject({ record: { undescribedStores: ['D1'] }, at: NOW.toISOString() });
    expect(seen.surfaces[0]!.actors.length).toBeGreaterThan(0);
    expect(Object.keys(seen.surfaces[0]!.purposes)).toEqual(['C1', 'C2', 'C3']);
    expect(await run.json('11-quantum/rev-0/round-1/surfaces/raw.json')).toEqual({ call: 'surfaces' });
    await expect(runSurfaces(run, { deps })).rejects.toThrow(/already described/);
    const failing: Partial<QuantumDeps> = { proposeSurfaces: async () => ({ record: null, usage: [], findings: [{ ruleId: 'LLM-HTTP-ERROR', severity: 'blocking', path: '', message: 'HTTP 503' }] }) };
    const other = await clinicRun();
    await recordRound(other, WHO);
    await expect(runSurfaces(other, { deps: failing })).rejects.toThrow(QuantumLlmFailed);
    expect((await quantumStatus(other)).rounds[0]!.surfaces).toBeNull();
  });

  it('keeps nothing when the provider fails, so the call can be tried again', async () => {
    const run = await clinicRun();
    await recordRound(run, WHO);
    const failing: Partial<QuantumDeps> = {
      proposePartitions: async () => ({ proposals: [], usage: [], findings: [{ ruleId: 'LLM-HTTP-ERROR', severity: 'blocking', path: '', message: 'HTTP 503' }] }),
    };
    await expect(runPartitions(run, { deps: failing })).rejects.toThrow(QuantumLlmFailed);
    expect((await quantumStatus(run)).rounds[0]!.partitions).toBeNull();
    await expect(runPartitions(run, { deps: fakes().deps })).resolves.toBeTruthy();
  });

  it('builds options A/B/C from the count, guards the reviewer’s partition and confirms only a fresh guard', async () => {
    const run = await clinicRun();
    await recordRound(run, WHO);
    await expect(checkPartition(run, { groups: [['C1', 'C2', 'C3']], baseOption: 'A' })).rejects.toThrow(/Option A does not exist/);
    const problem = (await run.json('11-quantum/rev-0/round-1/problem.json')).problem;
    const { deps, seen } = fakes([], { proposals: [], signals: signals(problem) });
    const counted = await runCount(run, { deps }, NOW);
    const leader = counted.rounds[0]!.options!.leader!;
    expect(seen.counts[0]!.leaderCount).toBe(leader.k);
    const options = counted.rounds[0]!.count!.options;
    expect(options.map((o) => o.option)).toEqual(['A', 'B', 'C'].slice(0, options.length));
    expect(await run.json('11-quantum/rev-0/round-1/count/raw.json')).toEqual({ call: 'count' });
    await expect(runCount(run, { deps })).rejects.toThrow(/already proposed/);

    await expect(confirmPartition(run, { groups: options[0]!.groups, ...WHO })).rejects.toThrow(/Run the guard again/);
    const checked = await checkPartition(run, { groups: options[0]!.groups, baseOption: 'A' }, NOW);
    expect(checked.guard.status).not.toBe('BLOCKED');
    expect(checked.status.rounds[0]!.guard?.digest).toBe(checked.guard.digest);
    const other = JSON.stringify(options[0]!.groups) === JSON.stringify([['C1', 'C2', 'C3']]) ? [['C1'], ['C2'], ['C3']] : [['C1', 'C2', 'C3']];
    await expect(confirmPartition(run, { groups: other, ...WHO })).rejects.toThrow(QuantumRefused);
    const blocked = await checkPartition(run, { groups: [['C1']] });
    expect(blocked.guard.status).toBe('BLOCKED');
    await expect(confirmPartition(run, { groups: [['C1']], ...WHO })).rejects.toThrow(/Guard blocked/);

    await checkPartition(run, { groups: options[0]!.groups, baseOption: 'A' }, NOW);
    const confirmed = await confirmPartition(run, { groups: options[0]!.groups, ...WHO }, NOW);
    expect(confirmed.selection).toMatchObject({ round: 1, option: 'A', actor: 'reviewer', provenance: 'HUMAN_DECISION' });
    expect(confirmed.recheck).toEqual({ status: 'CURRENT', guard: null });
    expect((await confirmedQuantum(run, 0)).selection.groups).toEqual(options[0]!.groups);
  });

  it('starts a new round from the previous review with feedback; a changed problem makes the selection STALE', async () => {
    const run = await clinicRun();
    await expect(startNextRound(run, 'more quanta')).rejects.toThrow(/not been recorded/);
    await recordRound(run, { ...WHO, keepShared: { D1: true } });
    await checkPartition(run, { groups: [['C1', 'C2', 'C3']] });
    await confirmPartition(run, { groups: [['C1', 'C2', 'C3']], ...WHO });
    await expect(startNextRound(run, '   ')).rejects.toThrow(QuantumBadRequest);
    await expect(startNextRound(run, 'x'.repeat(1501))).rejects.toThrow(QuantumBadRequest);

    const next = await startNextRound(run, 'REL3 is asynchronous.', NOW);
    expect(next.currentRound).toBe(2);
    expect(next.rounds.map((r) => [r.round, r.feedback])).toEqual([[1, null], [2, 'REL3 is asynchronous.']]);
    expect(next.proposal?.stores.find((s) => s.id === 'D1')?.keepShared).toBe(true);
    expect(next.recheck?.status).toBe('CURRENT');
    await expect(checkPartition(run, { groups: [['C1', 'C2', 'C3']] })).rejects.toThrow(/Round 2 has not been recorded/);

    const { deps, seen } = fakes();
    await recordRound(run, { ...WHO, modes: { REL3: 'ASYNC' } });
    await runPartitions(run, { deps });
    expect(seen.partitions[0]!.previousRound).toMatchObject({ round: 1, feedback: 'REL3 is asynchronous.', leaderGroups: expect.any(Array) });
    const status = await quantumStatus(run);
    expect(status.recheck?.status).toBe('STALE');
    await expect(confirmedQuantum(run, 0)).rejects.toThrow(/STALE/);
  });

  it('allows at most five rounds', async () => {
    const run = await clinicRun();
    for (let r = 1; r < MAX_ROUNDS; r += 1) {
      await recordRound(run, WHO);
      await startNextRound(run, `round ${r + 1}`);
    }
    await recordRound(run, WHO);
    await expect(startNextRound(run, 'again')).rejects.toThrow(/at most 5 rounds/);
  });
});
