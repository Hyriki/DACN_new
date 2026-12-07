import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../src/core/csv.js';
import { L2_STYLES, type Style, type StyleCombination } from '../src/steps/12-style/contract.js';
import type { Knowledge } from '../src/steps/12-style/knowledge.js';
import { withChainEvidence } from './combo-structure.js';
import { evaluate, type ObservedSystem } from './combo-validation.js';

function loadSupport(dir: string, systems: ObservedSystem[]) {
  const rows = parseCsv(readFileSync(join(dir, '05_validation/l2_member_evidence.csv'), 'utf8'));
  const expected = new Set(systems.map((s) => s.system));
  const seen = new Set<string>();
  const support = new Map<string, Set<Style>>();
  for (const r of rows) {
    const system = r.system ?? '';
    const style = L2_STYLES.find((s) => s === r.style);
    const key = JSON.stringify([system, style]);
    if (!expected.has(system) || !style || !['supported', 'partial'].includes(r.status ?? '')
      || !r.mechanism?.trim() || !r.source?.startsWith('https://') || seen.has(key)) {
      throw new Error(`Invalid or duplicate L2 member evidence for ${system}/${r.style}`);
    }
    seen.add(key);
    const confirmed = support.get(system) ?? new Set<Style>();
    if (r.status === 'supported') confirmed.add(style);
    support.set(system, confirmed);
  }
  if (support.size !== expected.size) throw new Error('Missing case review in L2 member evidence');
  return support;
}

export function supportedCombination(styles: readonly Style[], supported: ReadonlySet<Style>) {
  return styles.length === 1 || styles.every((s) => supported.has(s));
}

export function topThreeHits(ranked: Pick<StyleCombination, 'styles'>[], observed: Style[]) {
  const top = ranked.slice(0, 3);
  const contains = (c: Pick<StyleCombination, 'styles'>) => observed.every((s) => c.styles.includes(s));
  return {
    exact: top.some((c) => c.styles.length === observed.length && contains(c)),
    contains: top.some(contains),
  };
}

export function reportMemberEvidence(dir: string, k: Knowledge, systems: (ObservedSystem & { level2Workflow: string })[]) {
  const support = loadSupport(dir, systems);
  const control = evaluate(k, systems.map((s) => ({ ...s, level2Workflow: undefined })));
  console.log('\nMember evidence on the reviewed L2 control; exact/contains count systems once.');
  for (const bonus of [0, 0.10, 0.20]) {
    for (const mode of ['control', 'member gate', 'singletons only'] as const) {
      let exact = 0;
      let contains = 0;
      console.log(`\n${mode}, chain bonus ${bonus.toFixed(2)}`);
      for (const [i, sys] of systems.entries()) {
        const detail = control[i]!.level2!;
        const confirmed = support.get(sys.system)!;
        const scored = withChainEvidence(detail.candidates, sys.level2Workflow, bonus).filter(({ candidate }) => {
          if (mode === 'member gate') return supportedCombination(candidate.styles, confirmed);
          return mode !== 'singletons only' || candidate.styles.length === 1;
        });
        const ranked = scored.map((x) => x.candidate);
        const hits = topThreeHits(ranked, sys.level2);
        exact += Number(hits.exact);
        contains += Number(hits.contains);
        const index = detail.match ? ranked.indexOf(detail.match) : -1;
        const top = scored.slice(0, 3).map((x) => `${x.candidate.styles.join('+')}=${x.score.toFixed(5)}`);
        console.log(`${sys.system} | candidates=${ranked.length} | rank=${index < 0 ? 'excluded' : index + 1}`
          + ` | exact=${Number(hits.exact)} contains=${Number(hits.contains)} | ${top.join(', ')}`);
      }
      console.log(`Total exact=${exact}/${systems.length} contains=${contains}/${systems.length}`);
    }
  }
}
