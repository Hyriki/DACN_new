import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { Finding } from '../../contracts/finding.js';
import { DEFAULT_PREFERENCES, type ISO25010, type QuantumContext, type QuantumProblem, type QuantumRequirement } from './contract.js';
import { threeOptions } from './count.js';
import { verifyPartition } from './guard.js';
import { normalizeProblem } from './normalize.js';
import { analyze, combine, partitionIssues } from './solver.js';
import { type CallUsage, proposeCounts, proposePartitions } from './step.js';

// Stage 4.5's two LLM calls against the real provider, once each on clinic: 3 partition calls + 1 count call.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/11-quantum`. Artefacts go to out/live/11-quantum/<timestamp>/clinic/.
// Every call is new (useCache: false) and runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
//
// The problem is built from the clinic gold files as ADR 0006 point 2 says: components of model.json except
// external systems; edges from its relationships with their mode (a known mode without a source requirement is
// UNKNOWN); stores = step 2 data on the components holding an operation that reads or writes it, keep_shared
// taken as confirmed KEEP_SHARED; labels = step 6 architectural characteristics as "<ISO> · <id>". The ISO table
// below is this test's own; the pipeline owns the real one.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = fileURLToPath(new URL(`out/live/11-quantum/${stamp}/clinic`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const ISO: Record<string, ISO25010> = {
  performance: 'Performance efficiency', scalability: 'Flexibility', availability: 'Reliability', reliability: 'Reliability',
  security: 'Security', privacy: 'Security', data_integrity: 'Reliability', auditability: 'Security', modifiability: 'Maintainability',
  interoperability: 'Compatibility', deployment: 'Flexibility',
};

function clinicContext(): QuantumContext {
  const model = readJson('clinic/gold/model.json');
  const analysis = readJson('clinic/gold/2-workflows.json').analysis;
  const step3 = readJson('clinic/gold/3-components.json').output.components;
  const characteristics = readJson('clinic/gold/6-characteristics.json').output.characteristics;
  const mapping = readJson('clinic/gold/4-mapping.json').output.mappings;
  const input = readJson('clinic/input.json');

  const components = model.components.filter((c: any) => c.kind !== 'external_system').map((c: any) => ({ id: c.id, name: c.name }));
  const kept = new Set(components.map((c: { id: string }) => c.id));
  const edges = model.relationships.filter((r: any) => kept.has(r.from) && kept.has(r.to)).map((r: any, i: number) => ({
    id: `E${i + 1}`, source: r.from, target: r.to, weight: 1, localTransaction: false, basis: r.rationale ?? r.capability,
    mode: r.mode === 'sync' && r.sourceRequirementIds.length ? 'SYNC' : r.mode === 'async' && r.sourceRequirementIds.length ? 'ASYNC' : 'UNKNOWN',
  }));
  const holder = new Map<string, string>();
  for (const c of step3) for (const op of c.operationIds) if (!holder.has(op)) holder.set(op, c.id);
  const stores = analysis.data.flatMap((d: any) => {
    const members = [...new Set([...d.readBy, ...d.writtenBy].map((op: string) => holder.get(op)).filter((c): c is string => !!c && kept.has(c)))];
    return members.length ? [{ id: d.id, name: d.name, members, policy: d.policy === 'keep_shared' ? 'KEEP_SHARED' : 'SPLITTABLE', weight: 1, basis: d.policyReason ?? '' }] : [];
  });
  const labels: Record<string, string[]> = {};
  for (const ch of characteristics) {
    if (!ch.architectural || !ISO[ch.quality]) continue;
    for (const c of ch.componentIds) if (kept.has(c)) (labels[c] ??= []).push(`${ISO[ch.quality]} · ${ch.id}`);
  }
  const { problem, findings } = normalizeProblem({ components, edges, stores, keepApart: [], labels });
  expect(findings).toEqual([]);

  const kinds = [['functional_requirements', 'FR'], ['non_functional_requirements', 'NFR'], ['constraints', 'CONSTRAINT']] as const;
  const requirements: QuantumRequirement[] = kinds.flatMap(([key, kind]) => input[key].map((r: any) => ({
    id: r.id, kind, text: r.text,
    componentIds: [...new Set(mapping.filter((m: any) => m.target.requirementId === r.id).flatMap((m: any) => m.componentIds))] as string[],
  })));
  return { problem, requirements, preferences: DEFAULT_PREFERENCES, ranking: 'SYNC_FIRST', previousRound: null };
}

const options = { artefactDir, reasoningEffort: 'low' as const, useCache: false };
const usages: CallUsage[] = [];
const allFindings: Finding[] = [];
const notes: string[] = [];

afterAll(() => {
  console.table(usages.map((u) => ({
    call: u.name, ok: u.ok, attempts: u.attempts, prompt: u.usage.promptTokens, completion: u.usage.completionTokens,
    reasoning: u.usage.reasoningTokens, ms: u.latencyMs,
  })));
  console.log(notes.join('\n'));
  const notable = allFindings.filter((f) => f.severity !== 'info');
  if (notable.length) console.log(`Findings:\n${JSON.stringify(notable, null, 2)}`);
});

describe('11-quantum (live)', { timeout: 15 * 60_000 }, () => {
  const ctx = clinicContext();
  const problem: QuantumProblem = ctx.problem;
  const solver = analyze(problem, ctx.preferences, ctx.ranking);
  const leaderCount = solver.ranked[0]!.k;

  it('A. clinic: partition proposals, one call per focus, every kept one valid and distinct', async () => {
    notes.push(`problem: ${JSON.stringify(problem)}`);
    notes.push(`solver leader: ${solver.ranked[0]!.id} ${JSON.stringify(solver.ranked[0]!.groups)} vector ${solver.ranked[0]!.vector}`);
    const result = await proposePartitions(ctx, options);
    usages.push(...result.usage);
    allFindings.push(...result.findings);
    expect(result.usage.length).toBe(3);
    for (const p of result.proposals) {
      expect(partitionIssues(problem, p.groups)).toEqual([]);
      notes.push(`${p.id} ${JSON.stringify(p.groups)} | ${p.title} | ${p.rationale} | ${p.tradeoff} | evidence ${p.evidenceIds.join(',')}`);
    }
    const combined = combine(problem, ctx.preferences, ctx.ranking, solver, result.proposals);
    notes.push(`combine: ${JSON.stringify(combined.summary)}`);
    expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  });

  it('B. clinic: count proposals, guarded, and options A/B/C', async () => {
    const result = await proposeCounts({ ...ctx, leaderCount }, options);
    usages.push(...result.usage);
    allFindings.push(...result.findings);
    expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
    expect(result.record).not.toBeNull();
    const record = result.record!;
    notes.push(`signals: ${JSON.stringify(record.signals)}`);
    for (const p of record.proposals) {
      notes.push(`k=${p.llmCount} → guard ${p.guardedCount}: ${p.guardReason}\n  rationale: ${p.rationale}\n  checks: ${p.checks.join(' | ') || '-'}\n${p.criteria.map((c) => `  ${c.ruleId} [${c.evidenceIds.join(',')}] ${c.assessment}`).join('\n')}`);
    }
    expect(record.proposals.length).toBeGreaterThanOrEqual(1);
    const names = Object.fromEntries(problem.components.map((c) => [c.id, c.name]));
    const optionsABC = threeOptions(problem, record, ctx.preferences, names, ctx.ranking, leaderCount);
    for (const o of optionsABC) {
      const guard = verifyPartition(problem, o.groups, ctx.preferences, optionsABC, o.option);
      notes.push(`option ${o.option}: k=${o.k} ${JSON.stringify(o.groups)} score ${o.score} guardOk ${o.guardOk} sources ${o.sources.join('; ')} | guard ${guard.status} ${guard.warnings.join(' | ')}`);
    }
  });
});
