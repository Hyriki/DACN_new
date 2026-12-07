import type { StyleCombination } from '../src/steps/12-style/contract.js';
import { buildPool } from '../src/steps/12-style/evidence.js';
import type { Knowledge } from '../src/steps/12-style/knowledge.js';
import { evaluate, type ObservedSystem } from './combo-validation.js';

/** Only admissible combinations enter. Equal adjusted scores retain their original order. */
export function withChainEvidence(ranked: StyleCombination[], workflow: string, bonus: number) {
  const scored = ranked.map((candidate) => ({
    candidate,
    score: candidate.final + (workflow === 'sequential_pipeline' && candidate.styles.includes('pipeline') ? bonus : 0),
  }));
  return scored.sort((a, b) => Math.round(b.score * 1e9) - Math.round(a.score * 1e9));
}

export function reportStructure(k: Knowledge, systems: (ObservedSystem & { level2Workflow: string })[]) {
  const control = evaluate(k, systems.map((s) => ({ ...s, level2Workflow: undefined })));
  const contextual = evaluate(k, systems);
  const bonuses = [0, 0.05, 0.10, 0.15, 0.20];
  const hits = bonuses.map(() => 0);
  let contextHits = 0;
  console.log('\nReviewed L2 plus structure. Additive runs start independently from the reviewed control.');
  console.log('system | local workflow | control rank | contextual rank | additive ranks at ' + bonuses.join(', '));
  for (const [i, sys] of systems.entries()) {
    const row = control[i]!;
    const local = contextual[i]!;
    if (row.rank !== local.rank || row.top3.join() !== local.top3.join()) throw new Error('L1 changed');
    const detail = row.level2!;
    if (local.level2Rank !== null && local.level2Rank <= 3) contextHits++;
    const ranks = bonuses.map((bonus, j) => {
      const scored = withChainEvidence(detail.candidates, sys.level2Workflow, bonus);
      const idx = scored.findIndex((x) => x.candidate === detail.match);
      if (idx >= 0 && idx < 3) hits[j] = hits[j]! + 1;
      return idx < 0 ? 'excluded' : idx + 1;
    });
    console.log([sys.system, sys.level2Workflow, row.level2Rank, local.level2Rank, ranks.join(', ')].join(' | '));
    if (sys.system === 'Monzo') {
      const [proxy] = evaluate(k, [{ ...sys, level2Drivers: [], level2Workflow: 'unknown' }]);
      for (const [name, result] of [['system drivers', proxy!], ['child drivers', row]] as const) {
        const c = result.level2!.match!;
        console.log(`  Monzo ${name}: L1 ${result.rank}, layered #${result.level2Rank} Final=${c.final.toFixed(5)}, `
          + c.servedBy.map((x) => `${x.char}=${x.score.toFixed(5)}@${x.w}[${x.style}]`).join(' '));
      }
    }
    if (sys.system === 'Sentry Snuba') {
      for (const [name, d] of [['control', detail], ['context', local.level2!]] as const) {
        for (const [j, c] of d.candidates.entries()) {
          console.log(`  ${name} #${j + 1} ${c.styles.join('+')}: `
            + c.servedBy.map((x) => `${x.char}=${x.score.toFixed(5)}@${x.w}[${x.style}]`).join(' ')
            + ` Fit=${c.fit.toFixed(5)} A=${c.cohesion} C=${c.cross} Final=${c.final.toFixed(5)}`);
        }
      }
      for (const bonus of [0.10, 0.20]) {
        const scored = withChainEvidence(detail.candidates, sys.level2Workflow, bonus);
        console.log(`  Snuba +${bonus.toFixed(2)} top3: `
          + scored.slice(0, 3).map((x) => `${x.candidate.styles.join('+')}=${x.score.toFixed(5)}`).join(', '));
      }
      for (const workflow of [undefined, sys.level2Workflow]) {
        const drivers = sys.level2Drivers?.length ? sys.level2Drivers : sys.drivers;
        const w = Object.fromEntries(drivers.map((d) => [d, 1 / drivers.length]));
        const { pooled } = buildPool(k, w, { q: workflow ? { workflow_shape: workflow } : {}, org: {}, system: {} });
        for (const char of Object.keys(w)) {
          const cell = pooled.get(`pipeline|${char}`);
          console.log(`  ${workflow ?? 'control'} pipeline ${char} evidence: `
            + (cell?.items.map((x) => `${x.source}/${x.ref}(m=${x.m.toFixed(3)},x=${x.x.toFixed(3)})`).join(', ') ?? 'prior'));
        }
      }
    }
  }
  console.log(`Context exact top3: ${contextHits}/${systems.length}. Additive exact top3: `
    + hits.map((h, i) => `${bonuses[i]}=${h}/${systems.length}`).join(', '));
}
