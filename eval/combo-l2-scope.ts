// Paired comparison on the original seven labels. Only conditional L2 inputs vary.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../src/core/csv.js';
import { L2_STYLES } from '../src/steps/12-style/contract.js';
import { KNOWLEDGE_DIR, knownCharacteristic, loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, loadObserved, withoutOwnCases } from './combo-validation.js';
import { reportStructure } from './combo-structure.js';
import { loadCompositeCases, reportMemberEvidence } from './combo-member-evidence.js';
import { reportKeystone } from './combo-keystone.js';

const dir = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? KNOWLEDGE_DIR;
const systems = loadObserved(dir);
const knowledge = loadKnowledge(dir);
const keystone = process.argv.includes('--keystone-ablation');
const expanded = process.argv.includes('--multistyle') || keystone;
const added = expanded ? loadCompositeCases(dir, knowledge) : [];
const k = withoutOwnCases(knowledge, [...systems, ...added]);
if (expanded) {
  const historicalPool = withoutOwnCases(knowledge, systems);
  const retained = new Set(k.cases.map((r) => r.case_id));
  const removed = historicalPool.cases.filter((r) => !retained.has(r.case_id));
  console.log(`Practice cases retained after union holdout: ${k.cases.length}/${knowledge.cases.length}; additional removals: ${removed.map((r) => r.case_id).join(', ') || 'none'}`);
}
const labelled = systems.filter((s) => s.level2.length > 0);
const rows = parseCsv(readFileSync(join(dir, '05_validation/observed_l2_scope.csv'), 'utf8'));
const records = new Map(rows.map((row) => [row.system, row]));
if (records.size !== rows.length || rows.length !== labelled.length || !rows.length) {
  throw new Error('Expected exactly one scope record per labelled system');
}

const reviewed = labelled.map((s) => {
  const row = records.get(s.system);
  const parent = s.level1.find((style) => style === row?.parent);
  if (!row?.unit || !row.sources || !row.structure_evidence || !row.driver_evidence || !parent) {
    throw new Error(`Incomplete scope record or parent outside observed L1 for ${s.system}`);
  }
  const drivers = (row.drivers ?? '').split(';').filter(Boolean);
  if (new Set(drivers).size !== drivers.length || drivers.some((d) => !knownCharacteristic(k, d, L2_STYLES))) {
    throw new Error(`Unknown or repeated L2 driver for ${s.system}`);
  }
  return { ...s, level2Parent: [parent], level2Drivers: drivers };
});

for (const mode of ['baseline', 'parent only', 'drivers only', 'parent and drivers'] as const) {
  const inputs = reviewed.map((s) => ({
    ...s,
    level2Parent: mode === 'drivers only' || mode === 'baseline' ? s.level1 : s.level2Parent,
    level2Drivers: mode === 'parent only' || mode === 'baseline' ? [] : s.level2Drivers,
  }));
  const results = evaluate(k, inputs);
  console.log(`\n${mode}: exact conditional L2 hit@3 ${results.filter((r) => r.level2Rank !== null && r.level2Rank <= 3).length}/${results.length}`);
  for (const [i, r] of results.entries()) {
    const d = r.level2!;
    const childDrivers = inputs[i]!.level2Drivers;
    console.log(`  ${r.system}: L1 rank ${r.rank}, ${d.parent} -> ${d.label} rank ${r.level2Rank ?? 'excluded'}/${d.admissible}`
      + `, drivers=${childDrivers.length ? childDrivers.join('+') : 'system proxy'}`
      + `, Final=${d.match?.final.toFixed(5) ?? 'n/a'}, C=${d.match?.cross ?? 'n/a'}, top3=`
      + d.top3.map((c) => `${c.styles.join('+')} (${c.final.toFixed(5)})`).join(', '));
  }
}

if (expanded || process.argv.includes('--structure') || process.argv.includes('--member-evidence')) {
  const scoped = reviewed.map((sys) => {
    const workflow = records.get(sys.system)?.workflow_shape;
    if (!workflow || !['unknown', 'sequential_pipeline', 'plugin_variability', 'event_stream'].includes(workflow)) {
      throw new Error(`Missing or unrecognized local workflow for ${sys.system}`);
    }
    return { ...sys, level2Workflow: workflow };
  });
  if (process.argv.includes('--structure')) reportStructure(k, scoped);
  if (process.argv.includes('--multistyle') || process.argv.includes('--member-evidence')) reportMemberEvidence(dir, k, scoped, added);
  if (keystone) reportKeystone(dir, k, scoped, added);
}
