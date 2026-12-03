import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StyleInput } from '../steps/12-style/contract.js';
import { loadKnowledge } from '../steps/12-style/knowledge.js';
import { recommendStyles } from '../steps/12-style/step.js';
import { MemoryRunStore } from '../store/memory-run-store.js';
import { runOf, type RunHandle } from '../store/run-store.js';
import { styleProfile, StyleProfileRefused } from './style-profile.js';

const gold = (name: string) => JSON.parse(readFileSync(new URL(`../../cases/clinic/gold/${name}.json`, import.meta.url), 'utf8'));
const input = JSON.parse(readFileSync(new URL('../../cases/clinic/input.json', import.meta.url), 'utf8'));

let dir = '';
const savedDir = process.env.QUANTUM_HANDOFF_DIR;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
  if (savedDir === undefined) delete process.env.QUANTUM_HANDOFF_DIR;
  else process.env.QUANTUM_HANDOFF_DIR = savedDir;
});

/** A clinic run at revision 0 from the gold fixtures: C1 and C3 hold operations, C2 holds none. */
async function clinicRun(): Promise<RunHandle> {
  const run = runOf(new MemoryRunStore(), 'clinic', '2026-12-03T00-00-00-000Z');
  await run.ensure();
  await run.writeJson('0-input/output.json', input);
  await run.writeJson('2-workflows/output.json', gold('2-workflows').analysis);
  await run.writeJson('3-components/output.json', gold('3-components').output);
  await run.writeJson('6-characteristics/rev-0/output.json', gold('6-characteristics').output);
  await run.writeJson('model.json', { revision: 0, stopped: 'no_issues', openIssueIds: [], ...gold('model') });
  return run;
}

/** A handoff for `revision` and a Quantum Studio receipt whose confirmed choice is `groups`. */
async function withReceipt(run: RunHandle, groups: string[][], state = 'CONFIRMED', revision = 0) {
  dir = mkdtempSync(join(tmpdir(), 'dacn-style-profile-'));
  process.env.QUANTUM_HANDOFF_DIR = dir;
  const handoffId = 'clinic__2026-12-03T00-00-00-000Z__rev0__0a1b2c3d';
  await run.writeJson('11-quantum-handoff/latest.json', { handoffId, revision, sentAt: 'x', bytes: 1, file: 'x', packageSha256: 'a'.repeat(64), artefactPath: 'x' });
  const vector = { sync_cross: 0, data_split: 0, async_shared: 0, characteristic_spread: 0, characteristic_mix: 0 };
  const selection = { option: 'A', modified: false, groups, k: groups.length, score: 1, vector, guard_status: 'PASSED', guard_warnings: [], actor: 'reviewer', rationale: 'ok', recorded_at: 'x', state };
  mkdirSync(join(dir, 'receipts'), { recursive: true });
  writeFileSync(join(dir, 'receipts', `${handoffId}.json`), JSON.stringify({
    handoff_id: handoffId, stage: 'OPTIMIZED', updated_at: 'x', events: [], optimizer: { candidates: 1, quantum_count: { proposals: [], options: [], selection } },
  }));
}

describe('style profile from a run (4.5 → 4.6)', () => {
  it('places relationships, data and step 6 needs on the quanta, with mode and policy', async () => {
    const profile = await styleProfile('/unused', await clinicRun(), [['C1'], ['C2', 'C3']]);
    expect(profile.groupsFrom).toBe('given');
    expect(profile.notes).toEqual([]);
    const p = profile.input as StyleInput;
    expect(p.system).toEqual({ id: 'clinic-2026-12-03T00-00-00-000Z', name: input.title });
    expect(p.quanta.map((q) => [q.id, q.label])).toEqual([['Q1', expect.any(String)], ['Q2', expect.stringContaining(' + ')]]);
    // REL1 C3→C2 sync stays inside Q2, REL2 C1→C2 sync crosses, REL3 C3→C1 has no known mode.
    expect(p.edges).toEqual([{ from: 'Q2', to: 'Q2', mode: 'SYNC' }, { from: 'Q1', to: 'Q2', mode: 'SYNC' }, { from: 'Q2', to: 'Q1', mode: 'UNKNOWN' }]);
    expect(p.stores).toEqual([
      { id: 'D1', policy: 'KEEP_SHARED', quanta: ['Q1'] }, { id: 'D2', policy: 'KEEP_SHARED', quanta: ['Q1'] },
      { id: 'D3', policy: 'SPLITTABLE', quanta: ['Q1'] }, { id: 'D4', policy: 'SPLITTABLE', quanta: ['Q2'] }, { id: 'D5', policy: 'SPLITTABLE', quanta: ['Q2'] },
    ]);
    // Only architectural needs count; the gold gives them no priority, so no importance is set.
    expect(p.characteristics).toEqual([{ name: 'data_integrity' }, { name: 'security' }]);
    expect(p.quanta.map((q) => q.characteristics.map((c) => c.name))).toEqual([['data_integrity', 'security'], ['security']]);
    expect(StyleInput.safeParse(p).success).toBe(true);
    expect(recommendStyles(p, loadKnowledge()).ok).toBe(true);
  });

  it('turns must/should/could into H/M/L when every need has a priority', async () => {
    const run = await clinicRun();
    const characteristics = gold('6-characteristics').output;
    characteristics.characteristics = characteristics.characteristics.map((c: { id: string }) => ({ ...c, priority: c.id === 'CH1' ? 'should' : 'must' }));
    await run.writeJson('6-characteristics/rev-0/output.json', characteristics);
    const p = (await styleProfile('/unused', run, [['C1', 'C2', 'C3']])).input as StyleInput;
    expect(p.characteristics).toEqual([{ name: 'data_integrity', importance: 'M' }, { name: 'security', importance: 'H' }]);
  });

  it('names what it leaves out instead of guessing', async () => {
    const profile = await styleProfile('/unused', await clinicRun(), [['C1', 'C9'], ['C1', 'C3']]);
    expect(profile.notes).toEqual([
      'Q1: C9 is not a component of revision 0; left out.',
      'Q2: C1 is already in Q1; left out here.',
      expect.stringMatching(/^C2 .* is in no quantum/),
    ]);
    const p = profile.input as StyleInput;
    expect(p.edges).toEqual([{ from: 'Q2', to: 'Q1', mode: 'UNKNOWN' }]);
  });

  it('takes the quanta Quantum Studio confirmed for the model revision', async () => {
    const run = await clinicRun();
    await withReceipt(run, [['C1', 'C2'], ['C3']]);
    const profile = await styleProfile('/unused', run);
    expect(profile.groupsFrom).toBe('quantum_studio');
    expect((profile.input as StyleInput).quanta.map((q) => q.id)).toEqual(['Q1', 'Q2']);
  });

  it('refuses without a confirmed choice for the current revision', async () => {
    const run = await clinicRun();
    await expect(styleProfile('/unused', run)).rejects.toThrow(/no Quantum Studio handoff/);
    await withReceipt(run, [['C1']], 'STALE');
    await expect(styleProfile('/unused', run)).rejects.toThrow(StyleProfileRefused);
    await withReceipt(run, [['C1']], 'CONFIRMED', 1);
    await expect(styleProfile('/unused', run)).rejects.toThrow(/revision 1, but the model is at revision 0/);
  });

  it('reads an old run without mode or policy as unknown', async () => {
    const run = await clinicRun();
    const model = gold('model');
    await run.writeJson('model.json', { revision: 0, ...model, relationships: model.relationships.map(({ mode: _, ...r }: Record<string, unknown>) => r) });
    const workflows = gold('2-workflows').analysis;
    await run.writeJson('2-workflows/output.json', { ...workflows, data: workflows.data.map(({ policy: _, policyReason: __, ...d }: Record<string, unknown>) => d) });
    const p = (await styleProfile('/unused', run, [['C1'], ['C2', 'C3']])).input as StyleInput;
    expect(new Set(p.edges.map((e) => e.mode))).toEqual(new Set(['UNKNOWN']));
    expect(new Set(p.stores.map((s) => s.policy))).toEqual(new Set(['UNKNOWN']));
  });
});
