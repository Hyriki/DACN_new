import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, loadObserved, summarize, withoutOwnCases } from './combo-validation.js';

// The validation against documented systems: a system whose observed combination is the top-ranked
// one scores hit@1, and one whose combination is not admissible gets no rank.

describe('combination validation against documented systems', () => {
  const k = loadKnowledge();

  it('finds no systems when the knowledge dir has no observed_systems.csv', () => {
    expect(loadObserved(mkdtempSync(join(tmpdir(), 'k-')))).toEqual([]);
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
    const s = summarize({ alpha: 1, rho: 0.02, piRaw: 0.25 }, rows);
    expect(s).toMatchObject({ n: 2, hit1: 0.5, hit3: 0.5, level2N: 0 });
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

