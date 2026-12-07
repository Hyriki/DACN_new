import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCsv } from '../../core/csv.js';
import { DISTRIBUTED_L1, L2_STYLES, STYLES, type StyleRecommendation } from './contract.js';
import { rocWeights } from './evidence.js';
import { BOOK_SOURCE_ID, ENGINE_CASE_IDS, KNOWLEDGE_DIR, knownCharacteristic, lambda, loadKnowledge, loadParams, PARAM_KEYS } from './knowledge.js';
import { RULES } from './rules.js';
import { decide, recommendStyles } from './step.js';

// Gold: the report §5 worked example, as computed by the stage's Python engine
// (engine/worked_example_beta.py, Beta scale, v0.13), stored in knowledge/style-selection/worked-example/.

// The worked example and the numbers below come from the Python engine, which saw practice cases PC01-PC19 only.
const k = loadKnowledge(KNOWLEDGE_DIR, { caseIds: ENGINE_CASE_IDS });
const WE = join(KNOWLEDGE_DIR, 'worked-example');
const workedExample = JSON.parse(readFileSync(join(WE, 'quanta.json'), 'utf8'));
const gold = (name: string) => parseCsv(readFileSync(join(WE, name), 'utf8'));
const QUANTUM_ID: Record<string, string> = { 'Q1 Catalog/Search': 'Q1', 'Q2 Order/Payment': 'Q2', 'Q3 Notification': 'Q3', 'Q4 Reporting/ETL': 'Q4' };

const run = (input: unknown = workedExample, review?: unknown) => {
  const result = recommendStyles(input, k, review);
  expect(result.ok).toBe(true);
  return { ...result, rec: result.recommendation as StyleRecommendation };
};

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('practice cases', () => {
  const live = loadKnowledge();
  const quotes = parseCsv(readFileSync(join(KNOWLEDGE_DIR, '03_practices', 'practice_case_quotes.csv'), 'utf8'));

  it('loads every case live; the engine fixtures keep PC01-PC19', () => {
    expect(live.cases.length).toBeGreaterThan(k.cases.length);
    expect(k.cases.map((c) => c.case_id)).toEqual([...ENGINE_CASE_IDS]);
  });

  it('backs every improved / degraded rating of a quoted case with a quote', () => {
    const quoted = new Set(quotes.map((q) => q.case_id));
    for (const c of live.cases.filter((x) => quoted.has(x.case_id ?? ''))) {
      for (const [col, dir] of [['improved', 'improved'], ['degraded', 'degraded']] as const) {
        for (const ch of (c[col] ?? '').split(';').filter(Boolean)) {
          const hit = quotes.some((q) => q.case_id === c.case_id && q.style === c.style_to_norm && q.characteristic === ch && (q.direction ?? '').startsWith(dir) && q.quote !== '');
          expect(hit, `${c.case_id} ${col} ${ch}`).toBe(true);
        }
      }
    }
  });

  it('service products add ratings no earlier source had, such as observability for service_based', () => {
    expect(knownCharacteristic(k, 'observability', ['service_based'])).toBe(false);
    expect(knownCharacteristic(live, 'observability', ['service_based'])).toBe(true);
  });
});

describe('knowledge', () => {
  it('reads the expert parameters on the star scale and converts π to the Beta scale', () => {
    expect(lambda(k.params)).toBe(0.5);
    expect(k.params.piRaw).toBe(0.25);
    expect(k.params.answerValues).toEqual({ fits_naturally: 1, extra_effort: 0.7, risky: 0.45, should_not: 0.1 });
    expect([...k.params.inherited]).toContain('fault_tolerance');
    expect(k.compat.get('microservices|orchestration_soa')).toBe(0.15);
  });

  it('reads every parameter from parameters.csv, one value per row, including the sweep', () => {
    const rows = parseCsv(readFileSync(join(KNOWLEDGE_DIR, 'parameters.csv'), 'utf8'));
    expect(new Set(rows.map((r) => r.key))).toEqual(new Set(PARAM_KEYS));
    expect(k.params.sweep).toEqual({ piRaw: [0.15, 0.25, 0.4], eta: [0, 0.2, 0.35], mu: [0.3, 0.5, 0.7] });
    expect(k.params.mModelA).toEqual({ EXTRACTED: 2, DERIVED: 1, MEASURED: 3 });
  });

  it('refuses a parameters.csv with a missing key or a value that is not a number', () => {
    const text = readFileSync(join(KNOWLEDGE_DIR, 'parameters.csv'), 'utf8');
    const write = (body: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'style-params-'));
      writeFileSync(join(dir, 'parameters.csv'), body);
      return dir;
    };
    expect(() => loadParams(write(text.split('\n').filter((l) => !l.startsWith('E12,pi,')).join('\n')))).toThrow(/missing pi/);
    expect(() => loadParams(write(text.replace('E14,mu,0.5,', 'E14,mu,half,')))).toThrow(/mu is not a number/);
  });

  it('keeps parameters.csv in line with the description in expert_parameters.csv', () => {
    // A default must appear in the `default` column and a sweep value in `allowed_or_example`, as a whole
    // number or word: 0.3 does not match 0.35, and a default does not match a value only listed as allowed.
    const prose = new Map(parseCsv(readFileSync(join(KNOWLEDGE_DIR, 'expert_parameters.csv'), 'utf8')).map((r) => [r.id, r]));
    const tokens = (text: string) => new Set(text.split(/[^A-Za-z0-9_.]+|\.(?!\d)/).filter(Boolean).flatMap((t) => [t, String(Number(t))]));
    const drift = parseCsv(readFileSync(join(KNOWLEDGE_DIR, 'parameters.csv'), 'utf8'))
      .filter((r) => {
        const row = prose.get(r.id);
        const text = (r.key ?? '').startsWith('sweep_') ? row?.allowed_or_example : row?.default;
        return !tokens(text ?? '').has(String(Number.isFinite(Number(r.value)) ? Number(r.value) : r.value));
      })
      .map((r) => `${r.id} ${r.key}=${r.value}`);
    expect(drift).toEqual([]);
  });

  it('knows a characteristic when some source rates it for the styles in question', () => {
    expect(['scalability', 'Fault tolerance', 'maintainability', 'cost', 'evolvability'].filter((n) => !knownCharacteristic(k, n, DISTRIBUTED_L1))).toEqual([]);
    expect(['data_integrity', 'privacy', 'auditability', 'interoperability', 'other'].filter((n) => knownCharacteristic(k, n, STYLES))).toEqual([]);
    // Model A rates security for pipeline, layered and orchestration_soa only: an L2 choice, not an L1 one.
    expect(knownCharacteristic(k, 'security', DISTRIBUTED_L1)).toBe(false);
    expect(knownCharacteristic(k, 'security', L2_STYLES)).toBe(true);
  });

  it('counts the book once: Model A rows copied from the book (FSA1_2020) are skipped, other Model A rows are kept', () => {
    const rows = parseCsv(readFileSync(join(KNOWLEDGE_DIR, '02_model_A/model_A_style_quality.csv'), 'utf8'));
    expect(rows.filter((r) => r.source_id === BOOK_SOURCE_ID && r.status === 'EXTRACTED').length).toBeGreaterThan(0);
    const modelA = k.staticItems.filter((i) => i.source === 'model_A');
    expect(modelA.some((i) => i.ref.startsWith(`${BOOK_SOURCE_ID}:`))).toBe(false);
    expect(modelA.some((i) => i.ref.startsWith('ALRAZGAN2025_T4:'))).toBe(true);
  });

  it('derives the eventual-consistency styles from style_features.csv', () => {
    expect([...k.eventualStyles].sort()).toEqual(['event_driven', 'space_based']);
  });
});

describe('worked example (report §5) against the Python engine', () => {
  const { rec } = run();

  it('ranks L1 with U_char, N, SF and U_L1', () => {
    const rows = gold('worked_example_beta_L1.csv');
    expect(rec.l1.map((r) => r.style)).toEqual(rows.map((r) => r.L1));
    rec.l1.forEach((r, i) => {
      const g = rows[i]!;
      expect(r.uChar).toBeCloseTo(Number(g.U_char), 2);
      expect(r.n).toBeCloseTo(Number(g.N), 2);
      expect(r.sf).toBeCloseTo(Number(g.SF), 3);
      expect(r.uL1).toBeCloseTo(Number(g.U_L1), 3);
    });
  });

  it('chooses the same L2 style per quantum, with the same Fit, C, Final and runner-up', () => {
    for (const g of gold('worked_example_beta_L2.csv')) {
      const choice = rec.bundles.find((b) => b.l1 === g.L1)!.quanta.find((c) => c.quantumId === QUANTUM_ID[g.quantum!])!;
      expect(choice.best!.style).toBe(g.style);
      expect(choice.best!.fit).toBeCloseTo(Number(g.fit), 3);
      expect(choice.best!.c).toBe(Number(g.compat));
      expect(choice.best!.final).toBeCloseTo(Number(g.final), 3);
      expect(`${choice.runnerUp!.style} (${choice.runnerUp!.final.toFixed(3)})`).toBe(g.runner_up);
      const engineFlags = choice.flags.filter((f) => ['L2_TOSS_UP', 'WEAK_COMPAT', 'LOW_FIT'].includes(f));
      expect(engineFlags.join(';')).toBe(g.flags);
    }
  });

  it('ranks the bundles by B with the same Q, coherence and heterogeneity', () => {
    const rows = gold('worked_example_beta_bundles.csv');
    expect(rec.bundles.map((b) => b.l1)).toEqual(rows.map((r) => r.L1));
    rec.bundles.forEach((b, i) => {
      const g = rows[i]!;
      expect(b.id).toBe(`B${i + 1}`);
      expect(b.q!).toBeCloseTo(Number(g.Q_mean_final), 3);
      expect(b.b).toBeCloseTo(Number(g.B), 3);
      expect(b.coherence).toBeCloseTo(Number(g.coherence), 3);
      expect(b.distinctL2).toBe(Number(g.distinct_L2_styles));
    });
  });

  it('keeps the bundle order over the whole (π, η, μ) sweep, as the engine test does', () => {
    expect(rec.diagnostics.bundleOrderStability).toBe(1);
  });

  it('never proposes microservices at L2 and excludes C < 0.4', () => {
    const q2 = rec.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q2')!;
    expect(q2.candidates.map((c) => c.style)).not.toContain('microservices');
    expect(q2.excluded).toContain('orchestration_soa');
    for (const c of q2.candidates) expect(c.final).toBeCloseTo(c.fit - 0.125 * (1 - c.c), 12);
  });

  it('makes all 12 review cards required, since only microservices ⊃ layered has a source (report 3.5.1)', () => {
    expect(rec.cards).toHaveLength(12);
    expect(rec.cards.every((c) => c.required)).toBe(true);
    const layered = rec.cards.find((c) => c.l1 === 'microservices' && c.quantumId === 'Q3')!;
    expect(layered.proposed).toBe('layered');
    expect(layered.sourceSupport).toBe(true);
    expect(layered.whatIf.find((w) => w.answer === 'should_not')!.chosen).not.toBe('layered');
  });

  it('reproduces scenario B (report 3.4.2): sync-heavy with shared data moves service_based into the top 3', () => {
    const input = clone(workedExample);
    input.edges = [
      { from: 'Q1', to: 'Q2', mode: 'SYNC' }, { from: 'Q1', to: 'Q3', mode: 'SYNC' }, { from: 'Q2', to: 'Q4', mode: 'SYNC' },
      { from: 'Q3', to: 'Q4', mode: 'SYNC' }, { from: 'Q2', to: 'Q3', mode: 'ASYNC' },
    ];
    input.stores = [
      { id: 'S1', policy: 'KEEP_SHARED', quanta: ['Q1', 'Q2'] }, { id: 'S2', policy: 'KEEP_SHARED', quanta: ['Q2', 'Q4'] },
      { id: 'S3', policy: 'SPLITTABLE', quanta: ['Q3'] },
    ];
    input.mustLinks = [{ id: 'M1', quanta: ['Q1', 'Q2'] }, { id: 'M2', quanta: ['Q2', 'Q2'] }];
    const { rec } = run(input);
    expect(rec.signals).toEqual({
      async_share: { value: 0.2, n: 5 }, shared_store_share: { value: 2 / 3, n: 3 }, crossing_atomic_share: { value: 0.5, n: 2 },
    });
    expect(rec.l1.map((r) => [r.style, Number(r.uL1.toFixed(3))])).toEqual([
      ['event_driven', 0.649], ['microservices', 0.584], ['service_based', 0.554], ['space_based', 0.536],
    ]);
  });

  it('adds the interface and structure flags the engine leaves out', () => {
    expect(rec.bundles[0]!.flags).toEqual(['SYNC_UNDER_EDA']);
    const q1 = rec.bundles[0]!.quanta.find((c) => c.quantumId === 'Q1')!;
    expect(q1.flags).toContain('L2_STYLE_UNSUPPORTED_BY_STRUCTURE');
  });
});

describe('S0 weights', () => {
  it('turns H/M/L into ROC weights, ties sharing the mean', () => {
    expect(rocWeights([['a'], ['b']])).toEqual({ a: 0.75, b: 0.25 });
    const input = clone(workedExample);
    input.characteristics = [{ name: 'Scalability', importance: 'H' }, { name: 'fault tolerance', importance: 'M' }, { name: 'overall-cost', importance: 'M' }];
    const { rec } = run(input);
    const w = rec.weights.find((s) => s.scope === 'system')!;
    expect(w.provenance).toBe('roc');
    expect(w.characteristics.map((c) => c.name)).toEqual(['scalability', 'fault_tolerance', 'overall_cost']);
    expect(w.characteristics[1]!.weight).toBeCloseTo(w.characteristics[2]!.weight, 12);
  });

  it('falls back to equal weights with a finding, and warns when every rating is H', () => {
    const input = clone(workedExample);
    input.characteristics = [{ name: 'scalability', importance: 'H' }, { name: 'elasticity' }];
    input.quanta[0].characteristics = [{ name: 'performance', importance: 'H' }, { name: 'simplicity', importance: 'H' }];
    const { rec, findings } = run(input);
    expect(rec.weights[0]!.provenance).toBe('equal');
    expect(findings.map((f) => f.ruleId)).toEqual(expect.arrayContaining([RULES.WEIGHTS_EQUAL, RULES.ALL_HIGH]));
  });

  it('gives a quantum without characteristics no L2 recommendation', () => {
    const input = clone(workedExample);
    input.quanta[3].characteristics = [];
    const { rec, findings } = run(input);
    expect(rec.insufficientQuanta).toEqual(['Q4']);
    expect(rec.bundles[0]!.quanta.map((c) => c.quantumId)).toEqual(['Q1', 'Q2', 'Q3']);
    expect(findings.some((f) => f.ruleId === RULES.INSUFFICIENT_EVIDENCE && f.recordId === 'Q4')).toBe(true);
  });

  it('warns about a characteristic no source rates and keeps its weight', () => {
    const input = clone(workedExample);
    input.characteristics = [...input.characteristics.map((c: { name: string }) => ({ name: c.name, importance: 'M' })), { name: 'security', importance: 'H' }];
    const { rec, findings } = run(input);
    expect(rec.state).toBe('RECOMMENDED');
    expect(rec.weights[0]!.characteristics.find((c) => c.name === 'security')!.weight).toBeGreaterThan(0);
    expect(findings.filter((f) => f.ruleId === RULES.UNKNOWN_CHARACTERISTIC)).toEqual([
      expect.objectContaining({ severity: 'warning', path: '/characteristics/security', recordId: 'system' }),
    ]);
  });

  it('gives a quantum whose characteristics no source rates no L2 recommendation', () => {
    const input = clone(workedExample);
    input.quanta[3].characteristics = [{ name: 'data integrity', importance: 'H' }, { name: 'privacy', importance: 'M' }];
    const { rec, findings } = run(input);
    expect(rec.insufficientQuanta).toEqual(['Q4']);
    expect(findings.filter((f) => f.ruleId === RULES.UNKNOWN_CHARACTERISTIC).map((f) => f.path)).toEqual(['/quanta/Q4/characteristics/data_integrity', '/quanta/Q4/characteristics/privacy']);
    expect(findings.some((f) => f.ruleId === RULES.INSUFFICIENT_EVIDENCE && f.recordId === 'Q4' && f.severity === 'warning')).toBe(true);
  });

  it('is INCOMPATIBLE when no source rates any system characteristic, instead of ranking ties', () => {
    const input = clone(workedExample);
    input.characteristics = [{ name: 'security', importance: 'H' }, { name: 'data_integrity', importance: 'M' }];
    const { rec, findings } = run(input);
    expect(rec.state).toBe('INCOMPATIBLE');
    expect(rec.l1).toEqual([]);
    expect(findings.find((f) => f.ruleId === RULES.INSUFFICIENT_EVIDENCE && f.severity === 'blocking')).toMatchObject({ path: '/characteristics' });
  });
});

describe('S1 and S2', () => {
  it('returns INCOMPATIBLE on a blocking gap', () => {
    const input = clone(workedExample);
    input.gaps = [{ id: 'GAP1', blocking: true, quanta: ['Q2'], description: 'payment cut not reviewed' }];
    const { rec, findings } = run(input);
    expect(rec.state).toBe('INCOMPATIBLE');
    expect(rec.bundles).toEqual([]);
    expect(findings[findings.length - 1]!.ruleId).toBe(RULES.BLOCKING_GAP);
  });

  it('keeps a blocking gap whose quantum reference is unknown, and drops only that reference', () => {
    const input = clone(workedExample);
    input.gaps = [{ id: 'GAP1', blocking: true, quanta: ['Q2', 'Q9'], description: '' }];
    const { rec, findings } = run(input);
    expect(rec.state).toBe('INCOMPATIBLE');
    expect(findings.find((f) => f.ruleId === RULES.UNKNOWN_QUANTUM)).toMatchObject({ path: '/gaps/0/quanta', recordId: 'GAP1' });
  });

  it('returns ok with an INCOMPATIBLE record when no system style is left, like a blocking gap', () => {
    const input = clone(workedExample);
    input.characteristics = [{ name: 'simplicity', importance: 'H', mandatory: true }];
    // Only service_based has more than 1★ on simplicity among the distributed styles; take that away.
    const noSimpleStyle = { ...k, book: { ...k.book, service_based: { ...k.book.service_based, simplicity: 1 } } };
    const result = recommendStyles(input, noSimpleStyle);
    expect(result.ok).toBe(true);
    expect(result.recommendation!.state).toBe('INCOMPATIBLE');
    expect(result.findings.some((f) => f.ruleId === RULES.NO_CANDIDATE && f.severity === 'blocking')).toBe(true);
  });

  it('with one quantum keeps every style at L1 and sets L2 = L1', () => {
    const input = clone(workedExample);
    input.quanta = [input.quanta[0]];
    input.edges = [];
    input.stores = [];
    input.mustLinks = [];
    const { rec } = run(input);
    expect(rec.s1.l1Candidates).toHaveLength(9);
    for (const b of rec.bundles) expect(b.quanta[0]!.best!.style).toBe(b.l1);
    expect(rec.cards).toEqual([]);
  });

  it('removes the multi-unit L2 styles under an APPROVED single-deployable constraint, and only warns under review', () => {
    const input = clone(workedExample);
    input.quanta[2].deploymentUnits = { value: 'single', status: 'APPROVED' };
    input.quanta[0].deploymentUnits = { value: 'single', status: 'UNDER_REVIEW' };
    const { rec, findings } = run(input);
    expect(rec.s1.l2Excluded.Q3).toEqual(['service_based', 'event_driven', 'space_based', 'orchestration_soa']);
    for (const b of rec.bundles) expect(['service_based', 'event_driven', 'space_based']).not.toContain(b.quanta[2]!.best!.style);
    expect(findings.some((f) => f.ruleId === RULES.CONSTRAINT_UNDER_REVIEW && f.recordId === 'Q1')).toBe(true);
  });

  it('vetoes a style with 1★ on a must-have characteristic', () => {
    const input = clone(workedExample);
    input.characteristics = [{ name: 'simplicity', weight: 0.6, mandatory: true }, { name: 'scalability', weight: 0.4 }];
    const { rec, findings } = run(input);
    const vetoed = rec.s2.rows.filter((r) => r.vetoedBy === 'simplicity').map((r) => r.style);
    expect(vetoed.length).toBeGreaterThan(0);
    for (const s of vetoed) expect(rec.l1.map((r) => r.style)).not.toContain(s);
    expect(findings.some((f) => f.ruleId === RULES.VETO)).toBe(true);
  });

  it('drops a reference to an unknown quantum with a finding', () => {
    const input = clone(workedExample);
    input.edges.push({ from: 'Q1', to: 'Q9', mode: 'ASYNC' });
    const { rec, findings } = run(input);
    expect(rec.signals.async_share).toEqual({ value: 0.8, n: 5 });
    expect(findings.some((f) => f.ruleId === RULES.UNKNOWN_QUANTUM && f.path === '/edges/5')).toBe(true);
  });

  it('blocks on a schema error', () => {
    const result = recommendStyles({ system: { id: 'x' }, characteristics: [], quanta: [] }, k);
    expect(result.ok).toBe(false);
    expect(result.findings.every((f) => f.ruleId === RULES.SCHEMA && f.severity === 'blocking')).toBe(true);
  });

  it('has neutral structural fit without structure data', () => {
    const input = clone(workedExample);
    input.edges = [];
    input.stores = [];
    input.mustLinks = [];
    const { rec } = run(input);
    const neutral = { value: 0.5, n: 0 };
    expect(rec.signals).toEqual({ async_share: neutral, shared_store_share: neutral, crossing_atomic_share: neutral });
    for (const r of rec.l1) expect(r.sf).toBe(0.5);
  });

  it('keeps a signal with no observations in SF as a neutral 0.5 instead of dropping it', () => {
    const input = clone(workedExample);
    input.edges = Array.from({ length: 10 }, (_, i) => ({ from: `Q${(i % 4) + 1}`, to: `Q${((i + 1) % 4) + 1}`, mode: 'ASYNC' }));
    input.stores = [];
    input.mustLinks = [];
    const { rec } = run(input);
    expect(rec.signals.shared_store_share).toEqual({ value: 0.5, n: 0 });
    const sf = Object.fromEntries(rec.l1.map((r) => [r.style, r.sf]));
    // async 10/10: event_driven f' = 11/12, service_based f' = 1/12; the two empty signals add 0.5 each.
    expect(sf.event_driven).toBeCloseTo((11 / 12 + 0.5 + 0.5) / 3, 12);
    expect(sf.service_based).toBeCloseTo((1 / 12 + 0.5 + 0.5) / 3, 12);
    expect(rec.l1.find((r) => r.style === 'event_driven')!.sfParts).toEqual({ async_share: 11 / 12, shared_store_share: 0.5, crossing_atomic_share: 0.5 });
  });
});

describe('L2-V review answers', () => {
  const answer = (over: Record<string, unknown>) => ({
    l1: 'microservices', quantumId: 'Q3', l2: 'layered', answer: 'should_not',
    reasons: [{ code: 'RC4' }], confidence: 'fairly_sure', scope: 'project', explanation: 'layering adds a hop on the hot path', ...over,
  });

  it('reruns L2 with a project override and marks the card answered', () => {
    const { rec } = run(workedExample, { answers: [answer({})] });
    const q3 = rec.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q3')!;
    expect(q3.best!.style).toBe('microkernel');
    expect(q3.excluded).toContain('layered');
    const card = rec.cards.find((c) => c.id === 'V-microservices-Q3')!;
    expect(card).toMatchObject({ proposed: 'microkernel', answered: true });
    // What-ifs keep the earlier override: layered stays excluded.
    expect(card.whatIf.map((w) => w.chosen)).not.toContain('layered');
  });

  it('forces an admissible alternative and rejects an inadmissible one', () => {
    const forced = run(workedExample, { answers: [answer({ answer: 'extra_effort', alternative: 'pipeline' })] }).rec;
    const q3 = forced.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q3')!;
    expect(q3).toMatchObject({ forced: true, best: { style: 'pipeline' } });

    const { findings } = run(workedExample, { answers: [answer({ answer: 'extra_effort', alternative: 'orchestration_soa' })] });
    expect(findings.some((f) => f.ruleId === RULES.REVIEW_BAD_ALTERNATIVE)).toBe(true);
  });

  it('queues a shared-scope answer without changing the result, and asks for an explanation', () => {
    const { rec, findings } = run(workedExample, { answers: [answer({ scope: 'shared', explanation: '' })] });
    expect(rec.proposals).toHaveLength(1);
    expect(rec.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q3')!.best!.style).toBe('layered');
    expect(findings.some((f) => f.ruleId === RULES.REVIEW_NO_EXPLANATION)).toBe(true);
  });

  it('ignores an answer for a card that does not exist', () => {
    const { findings } = run(workedExample, { answers: [answer({ l1: 'service_based' })] });
    expect(findings.some((f) => f.ruleId === RULES.REVIEW_UNKNOWN_CARD)).toBe(true);
  });

  it('ignores an answer about a style the card does not propose', () => {
    const { rec, findings } = run(workedExample, { answers: [answer({ l2: 'pipeline' })] });
    expect(findings.some((f) => f.ruleId === RULES.REVIEW_WRONG_STYLE && f.path === '/review/answers/0/l2')).toBe(true);
    expect(rec.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q3')!.best!.style).toBe('layered');
    expect(rec.cards.find((c) => c.id === 'V-microservices-Q3')!.answered).toBe(false);
  });

  it('keeps the later of two answers on the same card and says so', () => {
    const { rec, findings } = run(workedExample, { answers: [answer({}), answer({ answer: 'fits_naturally', reasons: [{ code: 'AGREE' }] })] });
    expect(findings.filter((f) => f.ruleId === RULES.REVIEW_DUPLICATE).map((f) => f.path)).toEqual(['/review/answers/0']);
    expect(rec.bundles.find((b) => b.l1 === 'microservices')!.quanta.find((c) => c.quantumId === 'Q3')!.best!.style).toBe('layered');
  });
});

describe('architect decision', () => {
  const { rec } = run();
  const now = new Date('2026-12-02T10:00:00Z');

  it('appends an approval of one bundle and warns about open required cards', () => {
    const first = decide(rec, [], { decision: 'HUMAN_APPROVED', l1: 'event_driven', comment: 'fits the async flows' }, now);
    expect(first.ok).toBe(true);
    expect(first.record).toMatchObject({ id: 'D1', decision: 'HUMAN_APPROVED', l1: 'event_driven', decidedAt: now.toISOString() });
    expect(first.findings.map((f) => f.ruleId)).toEqual([RULES.REQUIRED_CARDS_OPEN]);

    const second = decide(rec, first.decisions, { decision: 'HUMAN_REJECTED' }, now);
    expect(second.decisions.map((d) => d.id)).toEqual(['D1', 'D2']);
    expect(second.decisions[0]).toEqual(first.record);
    expect(second.findings.map((f) => f.ruleId)).toEqual([RULES.REJECT_NO_COMMENT]);
  });

  it('refuses an approval that names no bundle', () => {
    const result = decide(rec, [], { decision: 'HUMAN_APPROVED', l1: 'service_based' }, now);
    expect(result).toMatchObject({ ok: false, record: null, decisions: [] });
    expect(result.findings[0]!.ruleId).toBe(RULES.DECISION_INVALID);
  });
});
