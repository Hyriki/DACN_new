import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KNOWLEDGE_DIR, loadKnowledge } from '../src/steps/12-style/knowledge.js';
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
    const rec = recommendStyles(JSON.parse(readFileSync(join(KNOWLEDGE_DIR, 'worked-example/quanta.json'), 'utf8')), loadKnowledge(dir)).recommendation;
    if (!rec) throw new Error(`${s.label}: no recommendation`);
    return rec;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = SETTINGS.map((s) => ({ s, rec: run(s) }));
const base = results[0]!.rec;
// Failure control: the default setting must reproduce the report's worked example (U_L1 and B of event_driven).
const ed = base.bundles.find((b) => b.l1 === 'event_driven');
if (base.l1[0]?.style !== 'event_driven' || Math.abs(base.l1[0].uL1 - 0.694) > 0.0005 || !ed || Math.abs(ed.b - 0.670) > 0.0005) {
  console.error('default setting does not reproduce the worked example (event_driven U_L1 0.694, B 0.670)');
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
