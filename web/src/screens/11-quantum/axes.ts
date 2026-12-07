import type { AxisVector } from '../../api/types';

// The five cost axes of a candidate partition (src/steps/11-quantum/contract.ts AXIS_KEYS), in the solver's
// order, with the weight each has in the score J = 3·f0 + 6·f1 + f2 + 2·(f3 + f4) (ADR 0006).

// `short` heads a narrow table column; the full label goes in its title.
export const AXES: { key: keyof AxisVector; label: string; short: string; weight: number; hint: string }[] = [
  { key: 'syncCross', label: 'SYNC across boundary', short: 'SYNC×', weight: 3, hint: 'synchronous calls cut by a quantum boundary' },
  { key: 'dataSplit', label: 'Data split', short: 'Split', weight: 6, hint: 'data stores used from more than one quantum' },
  { key: 'asyncShared', label: 'ASYNC kept shared', short: 'Async', weight: 1, hint: 'asynchronous calls kept inside one quantum' },
  { key: 'characteristicSpread', label: 'Characteristic spread', short: 'Spread', weight: 2, hint: 'one characteristic spread over several quanta' },
  { key: 'characteristicMix', label: 'Characteristic mix', short: 'Mix', weight: 2, hint: 'different characteristics mixed in one quantum' },
];

/** The vector as labelled rows, in axis order. */
export const axisRows = (vector: AxisVector) => AXES.map((a) => ({ key: a.key, label: a.label, value: vector[a.key] ?? 0 }));

export const SCORE_NOTE = 'Score = 3×SYNC across + 6×data split + 1×ASYNC kept shared + 2×spread + 2×mix: a design cost, lower is better.';

export const ORIGIN = { SOLVER: 'Search', LLM: 'LLM', BOTH: 'Search + LLM' } as const;

/** A partition id as shown: a long content hash (X-b0ed23b4309ddf24) is cut, the full id stays in the tooltip. */
export const shortId = (id: string) => (id.length > 10 ? `${id.slice(0, 6)}…` : id);

/** Each quantum as component names, `Q1: A, B`. */
export const groupLines = (groups: string[][], names: Map<string, string>): string[] =>
  groups.map((g, i) => `Q${i + 1}: ${g.map((id) => names.get(id) ?? id).join(', ')}`);
