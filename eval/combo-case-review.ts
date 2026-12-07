// Counterfactuals for the three compatibility cells and the NYT parent-scope audit.
// Each comparison starts from the same held-out corpus and changes one assumption.
import type { Style } from '../src/steps/12-style/contract.js';
import { loadKnowledge, pairKey, type Knowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, loadObserved, withoutOwnCases } from './combo-validation.js';

const systems = loadObserved();
const baseline = withoutOwnCases(loadKnowledge(), systems);

function withCell(relation: 'C' | 'A', a: Style, b: Style, value: number): Knowledge {
  if (relation === 'C') return { ...baseline, compat: new Map(baseline.compat).set(pairKey(a, b), value) };
  if (!baseline.pairAffinity) throw new Error('The case review requires the v4 affinity table');
  const peer = new Map(baseline.pairAffinity).set(pairKey(a, b), value).set(pairKey(b, a), value);
  return { ...baseline, pairAffinity: peer };
}

function report(label: string, k: Knowledge) {
  const rows = evaluate(k, systems);
  const hits = (ranks: (number | null)[]) => ranks.filter((r) => r !== null && r <= 3).length;
  const l2 = rows.filter((r) => r.hasLevel2);
  console.log(`${label}: L1 ${hits(rows.map((r) => r.rank))}/${rows.length}, conditional L2 ${hits(l2.map((r) => r.level2Rank))}/${l2.length}`);
  for (const r of rows.filter((r) => ['Supabase', 'The New York Times', 'Prime Video VQA (before 2023)'].includes(r.system))) {
    console.log(`  ${r.system}: L1 rank ${r.rank ?? 'excluded'}` + (r.level2 ? `, L2 rank ${r.level2Rank ?? 'excluded'}, Final ${r.level2.match?.final.toFixed(5) ?? 'n/a'}` : ''));
  }
}

report('Committed v4', baseline);
report('D1 cell at 0.70', withCell('C', 'service_based', 'event_driven', 0.70));
report('D1 cell at 1.00', withCell('C', 'service_based', 'event_driven', 1));
report('Prime Video peer cell at 0.10', withCell('A', 'microservices', 'orchestration_soa', 0.10));
report('Layered/modular-monolith peer cell at 0.70', withCell('A', 'layered', 'modular_monolith', 0.70));

// Only this conditional L2 query uses a different parent. Its system-level label stays in the main evaluation.
const nyt = systems.find((s) => s.system === 'The New York Times');
if (!nyt) throw new Error('Missing NYT observation');
const [scoped] = evaluate(baseline, [{ ...nyt, level1: ['event_driven'] }]);
if (!scoped?.level2) throw new Error('Missing NYT conditional L2 result');
console.log(`NYT Denormalizer under event_driven alone: L2 rank ${scoped.level2Rank ?? 'excluded'}, Final ${scoped.level2.match?.final.toFixed(5) ?? 'n/a'}`);
