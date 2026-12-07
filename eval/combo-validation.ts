import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../src/core/csv.js';
import { defaultScorer, rankCombinations, type CombinationScope } from '../src/steps/12-style/combine.js';
import { L2_STYLES, STYLES, type Style, type StyleCombination } from '../src/steps/12-style/contract.js';
import { buildPool, type SourceName } from '../src/steps/12-style/evidence.js';
import { KNOWLEDGE_DIR, loadKnowledge, normName, type Knowledge } from '../src/steps/12-style/knowledge.js';
import { withSetting, type Setting } from './combo-sensitivity.js';

// pnpm eval:combo-validate [knowledge dir]
// Checks the combination score (ADR 0011) against publicly documented systems: their styles per level
// (04_compatibility/observed_systems.csv, coded by the compatibility work) and their quality drivers
// (05_validation/observed_drivers.csv, coded from the same sources). For each system the drivers
// become equal weights, and the observed level-1 combination is looked up in the ranked level-1
// combinations; the observed level-2 combination is looked up under the observed level 1.
// The number of quanta is not coded, so level 1 may be any one-tier combination (no S1 gate).

export interface ObservedSystem {
  system: string;
  level1: Style[];
  level2: Style[];
  drivers: string[];
  level2Parent?: Style[];
  level2Drivers?: string[];
  /** Optional child-only weights for evaluation counterfactuals. */
  level2Weights?: Record<string, number>;
  level2Workflow?: string;
}

function styles(value: string | undefined): Style[] {
  const names = (value ?? '').split('+').map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (!(STYLES as readonly string[]).includes(name)) throw new Error(`Unknown observed style: ${name}`);
  }
  return names.sort() as Style[];
}

export function loadObserved(knowledgeDir: string = KNOWLEDGE_DIR): ObservedSystem[] {
  const systemsFile = join(knowledgeDir, '04_compatibility', 'observed_systems.csv');
  if (!existsSync(systemsFile)) return [];
  const drivers = new Map(parseCsv(readFileSync(join(knowledgeDir, '05_validation', 'observed_drivers.csv'), 'utf8'))
    .map((r) => [r.system ?? '', (r.drivers ?? '').split(';').map((d) => d.trim()).filter(Boolean)]));
  const seen = new Set<string>();
  return parseCsv(readFileSync(systemsFile, 'utf8')).map((r) => {
    const system = r.system?.trim() ?? '';
    const observedDrivers = drivers.get(system);
    const level1 = styles(r.level_1);
    if (!system || seen.has(system) || !observedDrivers?.length || !level1.length) {
      throw new Error(`Incomplete or duplicate observed system: ${system}`);
    }
    seen.add(system);
    return { system, level1, level2: styles(r.level_2), drivers: observedDrivers };
  });
}

const key = (s: readonly Style[]) => [...s].sort().join('+');

/** 1-based rank of `observed` in `ranked`, or null when it is not admissible. */
const rankOf = (ranked: StyleCombination[], observed: Style[]) => {
  const i = ranked.findIndex((c) => key(c.styles) === key(observed));
  return i < 0 ? null : i + 1;
};

function equalWeights(drivers: string[]): Record<string, number> {
  return Object.fromEntries(drivers.map((d) => [normName(d), 1 / drivers.length]));
}

function scopeFor(k: Knowledge, sys: ObservedSystem, sources?: Set<SourceName>, w = equalWeights(sys.drivers), workflow?: string): CombinationScope {
  const pool = buildPool(k, w, { q: workflow ? { workflow_shape: workflow } : {}, org: {}, system: {} }, sources);
  return { id: sys.system, weights: pool.weights, pooled: pool.pooled, excluded: new Set() };
}

export interface SystemResult {
  system: string;
  observed: string;
  rank: number | null;
  top3: string[];
  /** Share of the observed styles found in the union of the top-3 combinations. */
  styleRecall: number;
  /** Same, for the top-3 single styles (the single-style baseline). */
  singleRecall: number;
  /** Chance that 3 admissible combinations drawn at random include the observed one. */
  chance: number;
  /** Null when the system has no coded level 2 or its level 2 is not admissible under its level 1. */
  level2Rank: number | null;
  hasLevel2: boolean;
  /** Conditional ranking under the coded L1. A null match with a label means the gates excluded it. */
  level2: {
    parent: string;
    label: string;
    admissible: number;
    candidates: StyleCombination[];
    match: StyleCombination | null;
    top3: StyleCombination[];
  } | null;
}

export function evaluate(k: Knowledge, systems: ObservedSystem[], sources?: Set<SourceName>, l2SizePenalty = k.params.comboSizePenalty): SystemResult[] {
  const scorer = defaultScorer(k);
  const lowerKnowledge = l2SizePenalty === k.params.comboSizePenalty ? k
    : { ...k, params: { ...k.params, comboSizePenalty: l2SizePenalty } };
  return systems.filter((s) => s.drivers.length > 0 && s.level1.length > 0).map((sys) => {
    const scope = scopeFor(k, sys, sources);
    const ranked = rankCombinations(k, scorer, STYLES, scope, null, false);
    const top3 = ranked.slice(0, 3);
    const singles = ranked.filter((c) => c.styles.length === 1).slice(0, 3);
    const recall = (combos: StyleCombination[]) => sys.level1.filter((s) => combos.some((c) => c.styles.includes(s))).length / sys.level1.length;
    let level2Rank: number | null = null;
    let level2: SystemResult['level2'] = null;
    if (sys.level2.length > 0) {
      const parent = sys.level2Parent ?? sys.level1;
      const drivers = sys.level2Drivers?.length ? sys.level2Drivers : sys.drivers;
      const childScope = sys.level2Weights || sys.level2Workflow || drivers !== sys.drivers
        ? scopeFor(k, sys, sources, sys.level2Weights ?? equalWeights(drivers), sys.level2Workflow) : scope;
      const lower = rankCombinations(lowerKnowledge, scorer, L2_STYLES, childScope, { styles: parent, scope }, false);
      level2Rank = rankOf(lower, sys.level2);
      level2 = {
        parent: key(parent), label: key(sys.level2), admissible: lower.length, candidates: lower,
        match: level2Rank === null ? null : lower[level2Rank - 1]!, top3: lower.slice(0, 3),
      };
    }
    const rank = rankOf(ranked, sys.level1);
    return {
      system: sys.system, observed: key(sys.level1), rank, top3: top3.map((c) => key(c.styles)),
      styleRecall: recall(top3), singleRecall: recall(singles), chance: rank === null ? 0 : Math.min(1, 3 / ranked.length), level2Rank, hasLevel2: level2 !== null, level2,
    };
  });
}

export interface Summary extends Setting { n: number; hit1: number; hit3: number; meanRank: number | null; styleRecall: number; singleRecall: number; chance: number; level2N: number; level2Hit3: number }

export function summarize(setting: Setting, rows: SystemResult[]): Summary {
  const n = rows.length;
  const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 1000) / 1000 : 0);
  const ranks = rows.flatMap((r) => (r.rank === null ? [] : [r.rank]));
  const l2 = rows.filter((r) => r.hasLevel2);
  return {
    ...setting, n,
    hit1: mean(rows.map((r) => (r.rank === 1 ? 1 : 0))),
    hit3: mean(rows.map((r) => (r.rank !== null && r.rank <= 3 ? 1 : 0))),
    meanRank: ranks.length ? mean(ranks) : null,
    styleRecall: mean(rows.map((r) => r.styleRecall)),
    singleRecall: mean(rows.map((r) => r.singleRecall)),
    chance: mean(rows.map((r) => r.chance)),
    level2N: l2.length,
    level2Hit3: mean(l2.map((r) => (r.level2Rank !== null && r.level2Rank <= 3 ? 1 : 0))),
  };
}

const GENERIC = new Set(['the', 'apache', 'reference', 'application', 'before', 'times', 'new', 'york', 'video', 'vqa']);

/**
 * Drops the practice cases about an observed system: a case whose organization contains a distinctive word
 * of the system's name (e.g. "segment", "temporal", "prime"... see GENERIC for the words that are skipped),
 * so a system's own case does not vote for its own answer. Over-matching only drops more cases.
 */
export function withoutOwnCases(k: Knowledge, systems: ObservedSystem[]): Knowledge {
  const words = new Set(systems.flatMap((s) => s.system.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GENERIC.has(w) && !/^\d+$/.test(w))));
  words.add('new york times');
  const hit = (org: string) => [...words].some((w) => org.toLowerCase().split(/[^a-z0-9]+/).includes(w) || (w.includes(' ') && org.toLowerCase().includes(w)));
  return { ...k, cases: k.cases.filter((c) => !hit(c.organization ?? '')) };
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? KNOWLEDGE_DIR;
  const systems = loadObserved(dir);
  const k0 = withoutOwnCases(loadKnowledge(dir), systems);
  if (systems.length === 0) {
    console.log(`no 04_compatibility/observed_systems.csv in ${dir}`);
    process.exit(1);
  }
  for (const [label, sources] of [['all sources (cases about the observed systems dropped)', undefined], ['without any practice case', new Set<SourceName>(['book', 'model_A', 'guideline'])]] as const) {
    console.log(`\n${label}`);
    console.log('α     ρ     hit@1  hit@3  mean rank  style recall@3  single-style recall@3  chance@3  L2 hit@3');
    for (const alpha of [1, 0.75, 0.5]) {
      for (const rho of [0, 0.02, 0.05]) {
        const setting = { alpha, rho, piRaw: k0.params.piRaw };
        const rows = evaluate(withSetting(k0, setting), systems, sources);
        const s = summarize(setting, rows);
        console.log(`${alpha.toFixed(2)}  ${rho.toFixed(2)}  ${s.hit1.toFixed(3)}  ${s.hit3.toFixed(3)}  ${(s.meanRank ?? NaN).toFixed(1).padStart(9)}  ${s.styleRecall.toFixed(3).padStart(14)}  ${s.singleRecall.toFixed(3).padStart(21)}  ${s.chance.toFixed(3).padStart(8)}  ${s.level2Hit3.toFixed(3)} (${s.level2N})`);
      }
    }
  }
  console.log('\nper system at α 1, ρ 0.02 (all sources):');
  for (const r of evaluate(withSetting(k0, { alpha: 1, rho: 0.02, piRaw: k0.params.piRaw }), systems)) {
    console.log(`  ${r.system.padEnd(34)} observed ${r.observed.padEnd(32)} rank ${String(r.rank ?? '—').padStart(3)}  top3 ${r.top3.join(', ')}  L2 rank ${r.level2Rank ?? '—'}`);
    const detail = r.level2;
    if (!detail) continue;
    console.log(`    L2 under ${detail.parent}: ${detail.label} rank ${r.level2Rank ?? 'excluded'} of ${detail.admissible} admissible`);
    const show = (c: StyleCombination) => `${key(c.styles)} Final=${c.final.toFixed(5)} Fit=${c.fit.toFixed(5)} A=${c.cohesion} C=${c.cross}`;
    if (detail.match) console.log(`    observed: ${show(detail.match)}`);
    detail.top3.forEach((c, i) => console.log(`    #${i + 1}: ${show(c)}`));
    const cutoff = detail.top3[2];
    if (cutoff && detail.match) {
      const weighted = new Map(detail.match.servedBy.map((c) => [c.char, c.w * c.score]));
      const deltas = cutoff.servedBy.map((c) => `${c.char}=${(c.w * c.score - weighted.get(c.char)!).toFixed(5)}`);
      console.log(`    #3 minus observed: Final=${(cutoff.final - detail.match.final).toFixed(5)}; weighted Fit differences: ${deltas.join(', ')}`);
    }
  }
}
