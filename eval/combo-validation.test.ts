import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, loadObserved, summarize, withoutOwnCases, type ObservedSystem } from './combo-validation.js';
import { withChainEvidence } from './combo-structure.js';

// The validation against documented systems: a system whose observed combination is the top-ranked
// one scores hit@1, and one whose combination is not admissible gets no rank.

describe('combination validation against documented systems', () => {
  const k = loadKnowledge();

  it('finds no systems when the knowledge dir has no observed_systems.csv', () => {
    expect(loadObserved(mkdtempSync(join(tmpdir(), 'k-')))).toEqual([]);
  });

  it('uses both files from the supplied knowledge directory and rejects an incomplete join', () => {
    const dir = mkdtempSync(join(tmpdir(), 'heldout-'));
    mkdirSync(join(dir, '04_compatibility'));
    mkdirSync(join(dir, '05_validation'));
    writeFileSync(join(dir, '04_compatibility/observed_systems.csv'), 'system,level_1,level_2\nExample,pipeline,');
    const drivers = join(dir, '05_validation/observed_drivers.csv');
    writeFileSync(drivers, 'system,drivers\nExample,performance');
    expect(loadObserved(dir)).toEqual([{ system: 'Example', level1: ['pipeline'], level2: [], drivers: ['performance'] }]);
    writeFileSync(drivers, 'system,drivers\nOther,reliability');
    expect(() => loadObserved(dir)).toThrow('Example');
  });

  it('ranks the observed combination and summarises hit@1 and hit@3', () => {
    const drivers = ['scalability', 'fault_tolerance'];
    const [top] = evaluate(k, [{ system: 'probe', level1: ['microservices'], level2: [], drivers }]);
    const best = top!.top3[0]!.split('+') as never[];
    const rows = evaluate(k, [
      { system: 'hit', level1: best, level2: [], drivers },
      { system: 'mixed tiers', level1: ['layered', 'microservices'], level2: [], drivers },
    ]);
    expect(rows[0]!.rank).toBe(1);
    // A combination that mixes tiers is never admissible, so it has no rank.
    expect(rows[1]!.rank).toBeNull();
    expect(rows[1]!.chance).toBe(0);
    const s = summarize({ alpha: 1, rho: 0.02, piRaw: 0.25 }, rows);
    expect(s).toMatchObject({ n: 2, hit1: 0.5, hit3: 0.5, level2N: 0 });
  });

  it('holds out all eight PR 5 cases that overlap the documented systems', () => {
    const heldOut = withoutOwnCases(k, loadObserved());
    const ids = heldOut.cases.map((c) => c.case_id);
    for (let i = 20; i <= 27; i++) expect(ids).not.toContain(`PC${i}`);
    expect(ids).toContain('PC28');
  });

  it('distinguishes an absent L2 label, an excluded label and an exact-set miss', () => {
    const linkedin = loadObserved().find((s) => s.system === 'LinkedIn')!;
    const [absent, excluded, miss] = evaluate(withoutOwnCases(k, loadObserved()), [
      { ...linkedin, level2: [] }, { ...linkedin, level2: ['microservices'] }, linkedin,
    ]);
    expect(absent!.level2).toBeNull();
    expect(excluded!.level2).toMatchObject({ label: 'microservices', match: null });
    expect(excluded!.level2Rank).toBeNull();
    expect(miss!.level2Rank).toBe(4);
    const detail = miss!.level2!;
    expect(detail.match?.styles).toEqual(['pipeline']);
    expect(detail.top3[2]?.styles).toEqual(['microkernel', 'pipeline']);
    expect(detail.top3[2]!.final - detail.match!.final).toBeCloseTo(0.00238, 5);
  });

  it('uses the reviewed parent and child drivers only at L2', () => {
    const systems = loadObserved();
    const nyt = systems.find((s) => s.system === 'The New York Times')!;
    const heldOut = withoutOwnCases(k, systems);
    const [baseline, parent, scoped] = evaluate(heldOut, [
      nyt, { ...nyt, level2Parent: ['event_driven'], level2Drivers: [] },
      { ...nyt, level2Parent: ['event_driven'], level2Drivers: ['performance'] },
    ]);
    expect(parent!.top3).toEqual(baseline!.top3);
    expect(scoped!.top3).toEqual(baseline!.top3);
    expect([baseline!.level2Rank, parent!.level2Rank]).toEqual([6, 2]);
    expect(scoped!.level2!.match!.servedBy.map((item) => item.char)).toEqual(['performance']);
  });

  it('isolates child weights and the L2 size cost while preserving the reference ranking', () => {
    const sys: ObservedSystem = { system: 'Identity', level1: ['service_based'], level2: ['layered', 'microkernel'], drivers: ['flexibility'] };
    const [base] = evaluate(k, [sys]);
    const [free] = evaluate(k, [sys], undefined, 0);
    const [weighted] = evaluate(k, [{ ...sys, level2Weights: { scalability: 0.5, deployability: 0.25, evolutionary: 0.25 } }]);
    for (const r of [free!, weighted!]) {
      expect(r.top3).toEqual(base!.top3);
      expect(r.rank).toBe(base!.rank);
      expect(r.level2!.admissible).toBe(base!.level2!.admissible);
    }
    for (const member of base!.level2!.candidates) {
      const other = free!.level2!.candidates.find((c) => c.styles.join() === member.styles.join())!;
      expect(other.fit).toBe(member.fit);
      expect(other.final - member.final).toBeCloseTo(k.params.comboSizePenalty * (member.styles.length - 1), 9);
    }
    expect(base!.level2!.match!.servedBy.map((d) => d.char)).toEqual(['flexibility']);
    expect(weighted!.level2!.match!.servedBy.map((d) => d.w).sort()).toEqual([0.25, 0.25, 0.5]);
  });

  it('applies chain evidence to admissible pipeline members once, leaving controls and source scores intact', () => {
    const systems = loadObserved();
    const snuba = systems.find((s) => s.system === 'Sentry Snuba')!;
    const monzo = systems.find((s) => s.system === 'Monzo')!;
    const kHeld = withoutOwnCases(k, systems);
    const inputs = [snuba, { ...monzo, level2Drivers: ['maintainability'] }];
    const [control, banking] = evaluate(kHeld, inputs);
    const [context, bankingAfter] = evaluate(kHeld, [{ ...snuba, level2Workflow: 'sequential_pipeline' }, inputs[1]!]);
    expect(context!.top3).toEqual(control!.top3);
    expect(bankingAfter).toEqual(banking);
    const ranked = control!.level2!.candidates;
    expect(withChainEvidence(ranked, 'unknown', 0.1).map((r) => r.candidate)).toEqual(ranked);
    const adjusted = withChainEvidence(ranked, 'sequential_pipeline', 0.1);
    expect(adjusted).toHaveLength(ranked.length);
    for (const { candidate, score } of adjusted) {
      expect(score - candidate.final).toBeCloseTo(candidate.styles.includes('pipeline') ? 0.1 : 0, 9);
    }
    expect(ranked.indexOf(control!.level2!.match!)).toBe(14);
    expect(adjusted[8]!.candidate).toBe(control!.level2!.match);
  });

  it('drops the practice cases about an observed system and keeps the others', () => {
    const kk = { ...k, cases: [{ organization: 'Twilio Segment' }, { organization: 'The Guardian' }, { organization: 'Apache Kafka users' }] };
    const out = withoutOwnCases(kk, [
      { system: 'Segment (2014-2017)', level1: [], level2: [], drivers: [] },
      { system: 'The New York Times', level1: [], level2: [], drivers: [] },
      { system: 'Apache NiFi', level1: [], level2: [], drivers: [] },
    ]);
    expect(out.cases.map((c) => c.organization)).toEqual(['The Guardian', 'Apache Kafka users']);
  });
});
