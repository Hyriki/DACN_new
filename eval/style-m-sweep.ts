import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ENGINE_CASE_IDS, KNOWLEDGE_DIR, loadKnowledge } from '../src/steps/12-style/knowledge.js';
import { V3_COMPAT_FILE } from './style-parity.js';
import { parseCsv } from '../src/core/csv.js';
import { recommendStyles } from '../src/steps/12-style/step.js';

// pnpm tsx eval/style-m-sweep.ts
// Sensitivity of stage 4.6 to the Beta source strengths (E1) and the prior strength alpha (E2) on the report's
// worked example (knowledge/style-selection/worked-example/quanta.json). Each setting copies the knowledge folder,
// changes rows of parameters.csv, and reruns the stage. Prints the L1 order, the bundle order and the L2 choice per
// quantum, and how many of the 12 L2 choices differ from the default setting. Used by
// docs/style-selection-formulas.md §13. No LLM, no database.

const NON_BOOK = ['m_model_a_extracted', 'm_model_a_derived', 'm_model_a_measured', 'm_case_max', 'm_guideline'];

interface Setting { label: string; set?: Record<string, number>; scaleNonBook?: number }

const SETTINGS: Setting[] = [
  { label: 'default (m_book 2, alpha 1)' },
  ...[0.5, 1, 4, 8].map((v) => ({ label: `m_book ${v}`, set: { m_book: v } })),
  ...[0.5, 2].map((v) => ({ label: `alpha ${v}`, set: { alpha: v } })),
  ...[0, 2].map((v) => ({ label: `non-book m x${v}`, scaleNonBook: v })),
];

function run(s: Setting) {
  const dir = mkdtempSync(join(tmpdir(), 'style-m-sweep-'));
  try {
    cpSync(KNOWLEDGE_DIR, dir, { recursive: true });
    const path = join(dir, 'parameters.csv');
    const rows = readFileSync(path, 'utf8').split('\n').map((line) => {
      const cells = line.split(',');
      const key = cells[1] ?? '';
      if (s.set?.[key] !== undefined) cells[2] = String(s.set[key]);
      if (s.scaleNonBook !== undefined && NON_BOOK.includes(key)) cells[2] = String(Number(cells[2]) * s.scaleNonBook);
      return cells.join(',');
    });
    writeFileSync(path, rows.join('\n'));
    // Same knowledge as the worked-example gold: practice cases PC01-PC19 and the v3 compatibility table.
    const k = {
      ...loadKnowledge(dir, { caseIds: ENGINE_CASE_IDS }),
      compat: new Map(parseCsv(readFileSync(V3_COMPAT_FILE, 'utf8')).map((r) => [`${r.system_style_L1}|${r.quantum_style_L2}`, Number(r.value)])),
    };
    const rec = recommendStyles(JSON.parse(readFileSync(join(KNOWLEDGE_DIR, 'worked-example/quanta.json'), 'utf8')), k).recommendation;
    if (!rec) throw new Error(`${s.label}: no recommendation`);
    return rec;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = SETTINGS.map((s) => ({ s, rec: run(s) }));
const base = results[0]!.rec;
// Failure control: the default setting must reproduce the worked-example gold (U_L1 and B of event_driven, ADR 0009).
const gold = (file: string) => parseCsv(readFileSync(join(KNOWLEDGE_DIR, 'worked-example', file), 'utf8')).find((r) => r.L1 === 'event_driven');
const goldU = Number(gold('worked_example_beta_L1.csv')?.U_L1);
const goldB = Number(gold('worked_example_beta_bundles.csv')?.B);
const ed = base.bundles.find((b) => b.l1 === 'event_driven');
const edL1 = base.l1.find((r) => r.style === 'event_driven');
if (!edL1 || Math.abs(edL1.uL1 - goldU) > 0.0005 || !ed || Math.abs(ed.b - goldB) > 0.0005) {
  console.error(`default setting does not reproduce the worked example (event_driven U_L1 ${goldU}, B ${goldB})`);
  process.exit(1);
}
const choices = (rec: typeof base) => rec.bundles.flatMap((b) => b.quanta.map((q) => `${b.l1}/${q.quantumId}=${q.best?.style ?? '-'}`));
const baseChoices = choices(base);
const order = (xs: string[]) => xs.join(' > ');

console.log('| Setting | L1 order (U_L1) | Bundle order (B) | L2 choices changed (of 12) |');
console.log('|---|---|---|---|');
for (const { s, rec } of results) {
  const l1 = order(rec.l1.map((r) => `${r.style} ${r.uL1.toFixed(3)}`));
  const b = order(rec.bundles.map((x) => `${x.l1} ${x.b.toFixed(3)}`));
  const now = choices(rec);
  const changed = now.filter((c, i) => c !== baseChoices[i]);
  console.log(`| ${s.label} | ${l1} | ${b} | ${changed.length}${changed.length ? ` (${changed.join(', ')})` : ''} |`);
}
