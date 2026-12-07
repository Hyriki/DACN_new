import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CombinationPlan, LevelNode } from '../src/steps/12-style/contract.js';
import { KNOWLEDGE_DIR, loadKnowledge, type Knowledge } from '../src/steps/12-style/knowledge.js';
import { recommendStyles } from '../src/steps/12-style/step.js';
import { loadParityCases } from './style-parity.js';

// pnpm tsx eval/combo-sensitivity.ts [knowledge dir]
// Sensitivity of the combination plans (ADR 0011) to the design choices of their score: the OWA
// orness α of the member scores, the size penalty ρ and the compatibility penalty π. Runs the
// worked example and the 60 seeded profiles of the parity set over the grid and reports, per
// setting, how often the top plan and the top-3 level-1 combinations stay as at the baseline.
// This measures stability, not correctness: the profiles have no known right answer.

export interface Setting { alpha: number; rho: number; piRaw: number }

export const GRID = {
  alpha: [1, 0.75, 0.5],
  rho: [0, 0.02, 0.05],
  piRaw: [0.15, 0.25, 0.4],
};

const combo = (n: LevelNode): string => n.chosen?.styles.join('+') ?? '—';

/** The whole plan as text: the level-1 combination, then each scope's path down to the atomic level. */
export function planSignature(plan: CombinationPlan): string {
  const path = (n: LevelNode): string => [combo(n), ...n.children.map(path)].join(' > ');
  return [combo(plan.root), ...plan.root.children.map((c) => `${c.scopeId}: ${path(c)}`)].join(' | ');
}

export const withSetting = (k: Knowledge, s: Setting): Knowledge =>
  ({ ...k, params: { ...k.params, comboOrness: s.alpha, comboSizePenalty: s.rho, piRaw: s.piRaw } });

export interface CaseResult { top: string; level1Top: string; top3: string[]; multiStyle: boolean }

export function runCase(input: unknown, k: Knowledge): CaseResult | null {
  const plans = recommendStyles(input, k).recommendation?.combinations ?? [];
  if (plans.length === 0) return null;
  return {
    top: planSignature(plans[0]!),
    level1Top: combo(plans[0]!.root),
    top3: plans.map((p) => combo(p.root)),
    multiStyle: plans[0]!.root.chosen!.styles.length > 1,
  };
}

const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / (A.size + B.size - inter || 1);
};

export interface SettingRow extends Setting {
  cases: number;
  /** Share of cases whose whole top plan equals the baseline's. */
  samePlan: number;
  /** Share of cases whose top level-1 combination equals the baseline's. */
  sameLevel1: number;
  /** Mean Jaccard overlap of the top-3 level-1 combinations with the baseline's. */
  top3Overlap: number;
  /** Share of cases whose top level-1 combination mixes more than one style. */
  multiStyle: number;
}

export function sweep(inputs: unknown[], k: Knowledge, grid = GRID, baseline: Setting = { alpha: k.params.comboOrness, rho: k.params.comboSizePenalty, piRaw: k.params.piRaw }): SettingRow[] {
  const base = inputs.map((input) => runCase(input, withSetting(k, baseline)));
  const rows: SettingRow[] = [];
  for (const alpha of grid.alpha) {
    for (const rho of grid.rho) {
      for (const piRaw of grid.piRaw) {
        const ks = withSetting(k, { alpha, rho, piRaw });
        let n = 0, plan = 0, l1 = 0, overlap = 0, multi = 0;
        inputs.forEach((input, i) => {
          const b = base[i];
          const r = runCase(input, ks);
          if (!b || !r) return;
          n++;
          if (r.top === b.top) plan++;
          if (r.level1Top === b.level1Top) l1++;
          overlap += jaccard(r.top3, b.top3);
          if (r.multiStyle) multi++;
        });
        const share = (x: number) => (n ? Math.round((x / n) * 1000) / 1000 : 0);
        rows.push({ alpha, rho, piRaw, cases: n, samePlan: share(plan), sameLevel1: share(l1), top3Overlap: share(overlap), multiStyle: share(multi) });
      }
    }
  }
  return rows;
}

export function loadInputs(): { id: string; input: unknown }[] {
  const worked = JSON.parse(readFileSync(join(KNOWLEDGE_DIR, 'worked-example', 'quanta.json'), 'utf8'));
  return [{ id: 'worked-example', input: worked }, ...loadParityCases().map((c) => ({ id: c.id, input: c.input }))];
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const k = loadKnowledge(process.argv[2] ?? KNOWLEDGE_DIR);
  const inputs = loadInputs();
  const rows = sweep(inputs.map((x) => x.input), k);
  console.log(`combination plans: ${inputs.length} profiles, baseline α ${k.params.comboOrness}, ρ ${k.params.comboSizePenalty}, π ${k.params.piRaw}, pair affinity ${k.pairAffinity ? 'from style_pair_affinity.csv' : 'placeholder from the nesting table'}`);
  console.log('α     ρ     π     same plan  same L1  top-3 overlap  L1 mixes styles');
  for (const r of rows) {
    console.log(`${r.alpha.toFixed(2)}  ${r.rho.toFixed(2)}  ${r.piRaw.toFixed(2)}  ${r.samePlan.toFixed(3).padStart(9)}  ${r.sameLevel1.toFixed(3).padStart(7)}  ${r.top3Overlap.toFixed(3).padStart(13)}  ${r.multiStyle.toFixed(3).padStart(15)}`);
  }
}
