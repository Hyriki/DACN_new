import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRunStore } from '../store/memory-run-store.js';
import { runOf, type RunHandle } from '../store/run-store.js';
import { canonicalJson, handoffDir, quantumStatus, sendQuantumHandoff, sha256 } from './quantum-handoff.js';

const gold = (name: string) => JSON.parse(readFileSync(new URL(`../../cases/clinic/gold/${name}.json`, import.meta.url), 'utf8'));
const input = JSON.parse(readFileSync(new URL('../../cases/clinic/input.json', import.meta.url), 'utf8'));
let dir = '';
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

/** A clinic run at revision 0 built from the gold fixtures, as run-case would store it. */
async function clinicRun(decision: 'accept' | 'reject' | null = 'accept'): Promise<RunHandle> {
  dir = mkdtempSync(join(tmpdir(), 'dacn-handoff-'));
  const run = runOf(new MemoryRunStore(), 'clinic', '2026-12-01T00-00-00-000Z');
  await run.ensure();
  await run.writeSummary({ phase: 'build', status: 'done', useCache: false, rows: [] });
  await run.writeJson('0-input/output.json', input);
  await run.writeJson('2-workflows/output.json', gold('2-workflows').analysis);
  await run.writeJson('4-mapping/output.json', gold('4-mapping').output);
  await run.writeJson('5-interactions/rev-0/output.json', gold('5-interactions').output);
  await run.writeJson('6-characteristics/rev-0/output.json', gold('6-characteristics').output);
  await run.writeJson('model.json', { revision: 0, stopped: 'no_issues', openIssueIds: [], ...gold('model') });
  if (decision) {
    await run.writeJson('9-review/reviews.json', { reviews: [{ id: 'V1', revision: 0, decision, comment: 'checked', reviewedAt: '2026-12-01T00:00:00.000Z', stopped: 'no_issues', openIssueIds: [] }] });
  }
  return run;
}

describe('quantum handoff through the shared folder', () => {
  it('writes the accepted revision to the inbox and records it on the run', async () => {
    const run = await clinicRun();
    const record = await sendQuantumHandoff('/unused', run, 0, new Date('2026-12-01T01:00:00.000Z'), dir);
    expect(record.handoffId).toMatch(/^clinic__2026-12-01T00-00-00-000Z__rev0__[0-9a-f]{8}$/);
    expect(existsSync(record.file)).toBe(true);
    const pkg = JSON.parse(readFileSync(record.file, 'utf8'));
    expect(pkg.source).toMatchObject({ handoff_id: record.handoffId, case_id: 'clinic', model_revision: 0, review_id: 'V1', review_decision: 'accept', inference_status: 'FRESH_LLM_RUN' });
    expect(pkg.provenance.components).toBe('LLM_PROPOSAL');
    expect(pkg.artifacts.model.components).toHaveLength(gold('model').components.length);
    expect(record.packageSha256).toBe(sha256(canonicalJson(pkg)));
    expect(await run.json('11-quantum-handoff/latest.json')).toEqual(record);
    expect(await run.json(record.artefactPath)).toEqual(pkg);
  });

  it('refuses a revision without Human Review "accept", and a revision that is not current', async () => {
    await expect(sendQuantumHandoff('/unused', await clinicRun('reject'), 0, new Date(), dir)).rejects.toThrow('no Human Review "accept"');
    await expect(sendQuantumHandoff('/unused', await clinicRun(null), 0, new Date(), dir)).rejects.toThrow('no Human Review "accept"');
    await expect(sendQuantumHandoff('/unused', await clinicRun(), 1, new Date(), dir)).rejects.toThrow('not the current component model');
  });

  it('refuses a package Quantum would refuse for broken references', async () => {
    const run = await clinicRun();
    const model = await run.json('model.json');
    model.components[0].responsibilities[0].sourceRequirementIds = ['R99'];
    await run.writeJson('model.json', model);
    await expect(sendQuantumHandoff('/unused', run, 0, new Date(), dir)).rejects.toThrow('cites unknown requirements: R99');
  });

  it('reads a receipt only when it belongs to the latest package and has the expected shape', async () => {
    const run = await clinicRun();
    expect(await quantumStatus('/unused', run, dir)).toEqual({ handoff: null, receipt: null, receiptError: null, shaMatches: null });
    const record = await sendQuantumHandoff('/unused', run, 0, new Date(), dir);
    expect((await quantumStatus('/unused', run, dir)).receipt).toBeNull();
    mkdirSync(join(dir, 'receipts'), { recursive: true });
    const path = join(dir, 'receipts', `${record.handoffId}.json`);
    const receipt = {
      handoff_id: record.handoffId, package_sha256: record.packageSha256, stage: 'OPTIMIZED', updated_at: '2026-12-01T02:00:00Z',
      events: [{ stage: 'IMPORTED', at: '2026-12-01T01:00:00Z' }, { stage: 'REVIEWED', at: '2026-12-01T01:30:00Z' }, { stage: 'OPTIMIZED', at: '2026-12-01T02:00:00Z' }],
      review: { actor: 'Sang', decision: 'APPROVED', recorded_at: '2026-12-01T01:30:00Z' },
      optimizer: { candidates: 3, feasible_found: 12, pareto: 4, recommended_candidate: 'A', search_status: 'OPTIMAL', backend: 'EXHAUSTIVE', groups: [['C1'], ['C2', 'C3']] },
    };
    writeFileSync(path, JSON.stringify(receipt));
    expect(await quantumStatus('/unused', run, dir)).toMatchObject({ receipt: { stage: 'OPTIMIZED', optimizer: { recommended_candidate: 'A' } }, receiptError: null, shaMatches: true });
    writeFileSync(path, JSON.stringify({ ...receipt, package_sha256: 'f'.repeat(64) }));
    expect((await quantumStatus('/unused', run, dir)).shaMatches).toBe(false);
    writeFileSync(path, JSON.stringify({ ...receipt, handoff_id: 'someone-else' }));
    expect(await quantumStatus('/unused', run, dir)).toMatchObject({ receipt: null, receiptError: 'Receipt belongs to another handoff.' });
    writeFileSync(path, JSON.stringify({ ...receipt, round: 2, stage: 'ROUND_STARTED', events: [...receipt.events, { stage: 'ROUND_STARTED', at: 'x', round: 2, reason: 'REL2 nên ASYNC' }] }));
    expect(await quantumStatus('/unused', run, dir)).toMatchObject({ receipt: { round: 2, stage: 'ROUND_STARTED' }, receiptError: null });
    writeFileSync(path, JSON.stringify({ ...receipt, round: 0 }));
    expect((await quantumStatus('/unused', run, dir)).receiptError).toContain('unexpected shape');
    writeFileSync(path, '{not json');
    expect((await quantumStatus('/unused', run, dir)).receiptError).toBe('Receipt is not valid JSON.');
    writeFileSync(path, JSON.stringify({ ...receipt, stage: 'DONE' }));
    expect((await quantumStatus('/unused', run, dir)).receiptError).toContain('unexpected shape');
  });

  it('reads the candidate options Quantum returns, and drops only a malformed list', async () => {
    const run = await clinicRun();
    const record = await sendQuantumHandoff('/unused', run, 0, new Date(), dir);
    mkdirSync(join(dir, 'receipts'), { recursive: true });
    const path = join(dir, 'receipts', `${record.handoffId}.json`);
    const option = { rank: 1, id: 'P004', origin: 'BOTH', pareto: true, groups: [['C1', 'C2'], ['C3']], group_names: [['Đặt lịch', 'Hủy lịch'], ['Tra cứu']],
      score: 0, vector: { sync_cross: 0, data_split: 0, async_shared: 0, characteristic_spread: 0, characteristic_mix: 0 }, rationale: 'C3 chỉ đọc (R4).' };
    const receipt = {
      handoff_id: record.handoffId, package_sha256: record.packageSha256, stage: 'OPTIMIZED', updated_at: '2026-12-01T02:00:00Z',
      events: [{ stage: 'OPTIMIZED', at: '2026-12-01T02:00:00Z' }],
      optimizer: { candidates: 1, recommended_candidate: 'P004', tied_with_leader: 1, options: [option] },
    };
    writeFileSync(path, JSON.stringify(receipt));
    expect((await quantumStatus('/unused', run, dir)).receipt?.optimizer?.options).toEqual([option]);
    writeFileSync(path, JSON.stringify({ ...receipt, optimizer: { ...receipt.optimizer, options: [{ ...option, vector: 'bad' }] } }));
    const kept = await quantumStatus('/unused', run, dir);
    expect(kept.receiptError).toBeNull();
    expect(kept.receipt?.optimizer).toMatchObject({ recommended_candidate: 'P004' });
    expect(kept.receipt?.optimizer?.options).toBeUndefined();
  });

  it('reads the quantum count options and the guarded choice, and drops only a malformed count', async () => {
    const run = await clinicRun();
    const record = await sendQuantumHandoff('/unused', run, 0, new Date(), dir);
    mkdirSync(join(dir, 'receipts'), { recursive: true });
    const path = join(dir, 'receipts', `${record.handoffId}.json`);
    const vector = { sync_cross: 0, data_split: 0, async_shared: 1, characteristic_spread: 0, characteristic_mix: 1 };
    const option = (label: 'A' | 'B' | 'C', k: number, groups: string[][]) => ({ option: label, k, id: `P00${k}`, groups, score: 2 * k, vector,
      sources: [`LLM k=${k}`], tradeoff: 'So với A: SYNC qua ranh giới +1.', llm_rationale: null });
    const count = {
      model: 'qwen3:4b',
      proposals: [{ llm_count: 3, guarded_count: 2, guard_reason: 'Chỉ có 2 cụm SYNC.', rationale: 'Ba bộ đặc tính.', checks: [],
        criteria: [{ rule_id: 'S69-DEFINITION', assessment: 'C1, C2 gọi SYNC.', evidence_ids: ['E1'] }] }],
      options: [option('A', 1, [['C1', 'C2', 'C3']]), option('B', 2, [['C1', 'C2'], ['C3']])],
      selection: { option: 'B', modified: true, groups: [['C1'], ['C2', 'C3']], k: 2, score: 5, vector, guard_status: 'PASSED_WITH_WARNINGS',
        guard_warnings: ['E1 C1→C2 là SYNC nhưng nằm ở hai quantum (S69-DEFINITION).'], actor: 'Sang', rationale: 'Tách C1.',
        recorded_at: 'x', state: 'STALE', recheck_status: 'PASSED_WITH_WARNINGS', recheck_findings: ['E2 cắt SYNC'] },
    };
    const receipt = { handoff_id: record.handoffId, package_sha256: record.packageSha256, stage: 'OPTIMIZED', updated_at: 'x',
      events: [{ stage: 'OPTIMIZED', at: 'x' }], optimizer: { candidates: 1, recommended_candidate: 'P001', quantum_count: count } };
    writeFileSync(path, JSON.stringify(receipt));
    expect((await quantumStatus('/unused', run, dir)).receipt?.optimizer?.quantum_count).toMatchObject({
      options: [{ option: 'A' }, { option: 'B', k: 2 }], selection: { option: 'B', modified: true, state: 'STALE' } });
    expect((await quantumStatus('/unused', run, dir)).receipt?.optimizer?.quantum_count?.dropped).toBeUndefined();
    const read = async (quantum_count: unknown) => {
      writeFileSync(path, JSON.stringify({ ...receipt, optimizer: { ...receipt.optimizer, quantum_count } }));
      const status = await quantumStatus('/unused', run, dir);
      expect(status.receiptError).toBeNull();
      return status.receipt?.optimizer?.quantum_count;
    };

    // Text an LLM wrote too long is cut with a visible marker, not a reason to drop the count.
    const long = 'x'.repeat(401);
    const clipped = await read({ ...count, proposals: [{ ...count.proposals[0], rationale: long }], options: [{ ...count.options[0], tradeoff: long }, count.options[1]] });
    expect(clipped?.proposals[0]?.rationale).toBe(`${'x'.repeat(399)}…`);
    expect(clipped?.options[0]?.tradeoff).toHaveLength(400);
    expect(clipped?.selection).toMatchObject({ option: 'B' });
    expect(clipped?.dropped).toBeUndefined();

    // A choice the guard blocked can never be shown as chosen; only the selection goes, with a line saying why.
    const blocked = await read({ ...count, selection: { ...count.selection, guard_status: 'BLOCKED' } });
    expect(blocked).toMatchObject({ options: [{ option: 'A' }, { option: 'B' }], proposals: [{ llm_count: 3 }] });
    expect(blocked?.selection).toBeUndefined();
    expect(blocked?.dropped).toEqual([expect.stringContaining('not passed by the guard (BLOCKED)')]);

    // One malformed option or criterion is dropped alone and listed.
    const partial = await read({ ...count, options: [{ ...count.options[0], vector: 'bad' }, count.options[1]],
      proposals: [{ ...count.proposals[0], criteria: [{ rule_id: 7 }, ...count.proposals[0]!.criteria] }] });
    expect(partial?.options?.map((o) => o.option)).toEqual(['B']);
    expect(partial?.proposals[0]?.criteria).toHaveLength(1);
    expect(partial?.dropped).toEqual([expect.stringContaining('Criterion 1 of proposal k=3'), expect.stringContaining('Option 1')]);

    // A count whose outer shape is wrong is replaced by an empty one that says so; the receipt is kept.
    const broken = await read({ ...count, options: 'bad' });
    expect(broken).toEqual({ proposals: [], options: [], dropped: [expect.stringContaining('unexpected shape at options')] });
  });

  it('uses <repo>/.runtime/quantum-handoff unless QUANTUM_HANDOFF_DIR is set', () => {
    expect(handoffDir('/repo/DACN_new', {})).toBe(resolve('/repo/.runtime/quantum-handoff'));
    expect(handoffDir('/repo/DACN_new', { QUANTUM_HANDOFF_DIR: '/shared/q' })).toBe(resolve('/shared/q'));
  });

  it('serializes canonically: sorted keys, no spaces, non-ASCII kept', () => {
    expect(canonicalJson({ b: 1, a: [true, null, 'Lịch'], c: { z: 0.5, y: undefined } })).toBe('{"a":[true,null,"Lịch"],"b":1,"c":{"z":0.5}}');
  });
});
