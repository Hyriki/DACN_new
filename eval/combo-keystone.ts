import { L2_STYLES } from '../src/steps/12-style/contract.js';
import { buildPool, EMPTY_CONTEXT } from '../src/steps/12-style/evidence.js';
import type { Knowledge } from '../src/steps/12-style/knowledge.js';
import { reportMemberEvidence, type ReviewedSystem } from './combo-member-evidence.js';

/** Cross a child-driver counterfactual at Keystone with a cohort-wide L2 size-cost ablation. */
export function reportKeystone(dir: string, k: Knowledge, historical: ReviewedSystem[], added: ReviewedSystem[]) {
  const focal = added.find((s) => s.system === 'OpenStack Identity');
  const mapping = k.charMap.get('flexibility');
  if (!focal || focal.level2Drivers?.join() !== 'flexibility' || !mapping?.length) {
    throw new Error('Expected the frozen OpenStack flexibility case and its book mapping');
  }
  const total = mapping.reduce((sum, r) => sum + r.strength, 0);
  const projection = Object.fromEntries(mapping.map((r) => [r.row, r.strength / total]));
  for (const [driver, weights] of [['direct', { flexibility: 1 }], ['projected', projection]] as const) {
    const cases = driver === 'direct' ? added : added.map((s) => s === focal ? { ...s, level2Weights: weights } : s);
    const pool = buildPool(k, weights, EMPTY_CONTEXT).pooled;
    console.log(`\nKeystone driver=${driver}, weights=${JSON.stringify(weights)}`);
    for (const style of L2_STYLES) {
      for (const name of Object.keys(weights)) {
        const cell = pool.get(`${style}|${name}`);
        console.log(`  ${style}/${name}: child score=${(cell?.score ?? 0.5).toFixed(5)}, mass=${(cell?.n ?? 0).toFixed(4)}, `
          + (cell?.items.map((i) => `${i.source}/${i.ref}`).join(', ') || 'prior only'));
      }
    }
    for (const rho of [k.params.comboSizePenalty, 0]) {
      console.log(`\nKeystone factorial: driver=${driver}, L2 rho=${rho.toFixed(2)}`);
      const results = reportMemberEvidence(dir, k, historical, cases, { l2SizePenalty: rho, chainBonuses: [0] });
      const detail = results.find((r) => r.system === focal.system)!.level2!;
      for (const [i, c] of detail.candidates.entries()) {
        console.log(`  Keystone #${i + 1} ${c.styles.join('+')}: Fit=${c.fit.toFixed(5)} A=${c.cohesion} C=${c.cross} `
          + `sizeCost=${(rho * (c.styles.length - 1)).toFixed(2)} Final=${c.final.toFixed(5)} `
          + c.servedBy.map((d) => `${d.char}=${d.score.toFixed(5)}@${d.w}[${d.style}]`).join(' '));
      }
    }
  }
}
