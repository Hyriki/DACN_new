// Checks the compatibility tables against style combinations observed in publicly documented systems
// (knowledge/style-selection/04_compatibility/observed_combinations.csv, one row per observed pair, with its source).
//
//   pnpm tsx eval/compat-observed.ts
//
// An observed pair that the table grades `should_not` is a suspect cell: real systems use what the table excludes.
// The reverse cannot be checked: a pair nobody was seen using is not evidence that it fails.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../src/core/csv.js';
import { COMPAT_DIR } from './compat-build.js';

export interface Observation { system: string; relation: 'same_level' | 'nested' | 'layering_rule'; a: string; b: string; value: number | undefined; level: string | undefined }

export function observations(dir: string = COMPAT_DIR): Observation[] {
  const read = (f: string) => parseCsv(readFileSync(join(dir, f), 'utf8'));
  const c = new Map(read('style_compatibility.csv').map((r) => [`${r.system_style_L1}|${r.quantum_style_L2}`, r]));
  const a = new Map(read('style_pair_affinity.csv').map((r) => [[r.style_a, r.style_b].sort().join('|'), r]));
  // layering_rule rows record a dependency rule over services, not a style pair: they are kept for the record and not checked.
  return read('observed_combinations.csv').filter((r) => r.relation !== 'layering_rule').map((r) => {
    const relation = r.relation as Observation['relation'];
    const row = relation === 'nested' ? c.get(`${r.style_a}|${r.style_b}`) : a.get([r.style_a, r.style_b].sort().join('|'));
    return { system: r.system ?? '', relation, a: r.style_a ?? '', b: r.style_b ?? '', value: row ? Number(row.value) : undefined, level: row?.level };
  });
}

export const suspects = (obs: Observation[]) => obs.filter((o) => o.level === 'should_not' || o.level === 'n/a' || !Number.isFinite(o.value));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const obs = observations();
  for (const o of obs) console.log(`${o.relation === 'nested' ? 'C' : 'A'}(${o.a}, ${o.b}) = ${o.value} ${o.level}  ← ${o.system}`);
  const bad = suspects(obs);
  console.log(`\n${obs.length} observations, ${new Set(obs.map((o) => o.system)).size} systems; ${bad.length} excluded or ungraded observed pairs:`);
  for (const o of bad) console.log(`  ${o.relation === 'nested' ? 'C' : 'A'}(${o.a}, ${o.b}) ← ${o.system}`);
}
