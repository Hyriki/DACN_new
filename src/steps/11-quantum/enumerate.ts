import type { Candidate, HardConstraint, Preferences, QuantumProblem, Ranking } from './contract.js';
import { cmp, compareNumbers, dominates, makeCandidate, rankingOrder, rankPrefix } from './costs.js';
import { Engine } from './engine.js';

// Exhaustive search. Two forms (and `enumerateUnits`, the plain list the revised ranking takes over SYNC clusters):
// - `enumerateComponents` (≤ 8 components): Studio's restricted-growth order over the components in input
//   order, every partition visited (infeasible ones too, so `P###` ids match Studio's).
// - `enumerateBlocks` (must-link blocks, 9..11 by default): the same order over blocks, a KEEP_APART pair is
//   pruned as soon as both ends are placed. Keeps the global frontier, the best partition per k and the
//   top 5 by `ranking_key`, without materialising every partition.

/** Visit every restricted-growth labelling of `engine.m` units; `leaf(k)` sees the full labelling in `engine.group`. */
function walk(engine: Engine, prune: boolean, leaf: (k: number) => void): void {
  const m = engine.m;
  const visit = (u: number, k: number): void => {
    if (u === m) { leaf(k); return; }
    for (let g = 0; g < k; g++) {
      if (prune && !engine.canPlace(u, g)) continue;
      engine.place(u, g);
      visit(u + 1, k);
      engine.unplace(u, g);
    }
    engine.place(u, k);
    visit(u + 1, k + 1);
    engine.unplace(u, k);
  };
  visit(0, 0);
}

/** Groups of a labelling in creation order, members in unit order (Studio's enumeration form). */
function creationGroups(engine: Engine, k: number): string[][] {
  const out: string[][] = Array.from({ length: k }, () => []);
  for (let u = 0; u < engine.m; u++) out[engine.group[u]!]!.push(...engine.units[u]!);
  return out;
}

export interface ComponentEnumeration {
  enumerated: number;
  /** Every feasible partition in enumeration order, id `P###`. */
  feasible: Candidate[];
}

/** Studio `analyze` for ≤ 8 components: ids are the 1-based enumeration index over all partitions. */
export function enumerateComponents(problem: QuantumProblem, rules: readonly HardConstraint[], prefs: Preferences): ComponentEnumeration {
  const ids = problem.components.map((c) => c.id);
  const engine = new Engine(problem, ids.map((id) => [id]), []);
  const position = new Map(ids.map((id, i) => [id, i]));
  const apart = rules.filter((r) => r.kind === 'KEEP_APART').map((r) => r.components.map((c) => position.get(c)!));
  const together = rules.filter((r) => r.kind !== 'KEEP_APART').map((r) => r.components.map((c) => position.get(c)!));
  const feasible: Candidate[] = [];
  let index = 0;
  walk(engine, false, (k) => {
    index += 1;
    const g = engine.group;
    if (apart.some(([a, b]) => g[a!] === g[b!])) return;
    if (together.some((members) => members.some((c) => g[c] !== g[members[0]!]))) return;
    feasible.push(makeCandidate(problem, `P${String(index).padStart(3, '0')}`, creationGroups(engine, k), prefs));
  });
  return { enumerated: index, feasible };
}

/**
 * Every partition of `units` (each kept whole) that keeps the KEEP_APART pairs between units, as candidates with
 * `X-<hash>` ids and string-sorted groups. Materialises all of them: for a handful of units only (Bell(8) = 4140).
 */
export function enumerateUnits(
  problem: QuantumProblem, units: readonly (readonly string[])[], apartPairs: readonly (readonly [string, string])[], prefs: Preferences,
): Candidate[] {
  const engine = new Engine(problem, units, apartPairs);
  const out: Candidate[] = [];
  walk(engine, true, () => out.push(makeCandidate(problem, engine.idOf(engine.group), engine.groupsOf(engine.group), prefs)));
  return out;
}

interface Kept { id: string; labels: Int32Array; k: number; v: number[]; key: number[] }
interface FrontierEntry { v: number[]; members: Kept[]; count: number }

export interface BlockEnumeration {
  enumerated: number;
  frontier: Candidate[];
  frontierTiesCapped: boolean;
  bestPerK: Map<number, Candidate>;
  top: Candidate[];
}

const byKey = (a: Kept, b: Kept) => compareNumbers(a.key, b.key) || cmp(a.id, b.id);

/** Insert into a list sorted by `order`, keeping at most `cap`; returns false when it would fall off. */
function insertSorted<T>(list: T[], item: T, cap: number, order: (a: T, b: T) => number): void {
  let i = list.length;
  while (i > 0 && order(item, list[i - 1]!) < 0) i--;
  if (i >= cap) return;
  list.splice(i, 0, item);
  if (list.length > cap) list.pop();
}

/**
 * Exact enumeration over must-link blocks. `tieCap` limits how many partitions are listed per frontier
 * vector (by k, then id; the count is exact). Groups are string-sorted, ids `X-<hash>` (costs.ts).
 */
export function enumerateBlocks(
  problem: QuantumProblem, blocks: readonly (readonly string[])[], apartPairs: readonly (readonly [string, string])[],
  prefs: Preferences, ranking: Ranking, options: { top?: number; tieCap?: number } = {},
): BlockEnumeration {
  const topN = options.top ?? 5;
  const tieCap = options.tieCap ?? 50;
  const engine = new Engine(problem, blocks, apartPairs);
  const frontier: FrontierEntry[] = [];
  const top: Kept[] = [];
  const best = new Map<number, Kept>();
  let leaves = 0;

  walk(engine, true, (k) => {
    leaves += 1;
    const v = engine.v;
    const key = rankPrefix(v, k, prefs, ranking);
    let id: string | undefined;
    let kept: Kept | undefined;
    const keep = (): Kept => {
      id ??= engine.idOf(engine.group);
      kept ??= { id, labels: Int32Array.from(engine.group), k, v: [...v], key };
      return kept;
    };

    // top N by the full ranking key (dominated partitions included)
    const worst = top[top.length - 1];
    if (top.length < topN || compareNumbers(key, worst!.key) <= 0) insertSorted(top, keep(), topN, byKey);

    // best per k
    const current = best.get(k);
    const c = current ? compareNumbers(key, current.key) : -1;
    if (c < 0 || (c === 0 && cmp(keep().id, current!.id) < 0)) best.set(k, keep());

    // global Pareto frontier
    let tie: FrontierEntry | undefined;
    for (const e of frontier) {
      if (e.v[0] === v[0] && e.v[1] === v[1] && e.v[2] === v[2] && e.v[3] === v[3] && e.v[4] === v[4]) { tie = e; break; }
      if (dominates(e.v, v)) return;
    }
    if (tie) {
      tie.count += 1;
      const last = tie.members[tie.members.length - 1]!;
      if (tie.members.length < tieCap || k <= last.k) {
        insertSorted(tie.members, keep(), tieCap, (a, b) => a.k - b.k || cmp(a.id, b.id));
      }
      return;
    }
    for (let i = frontier.length - 1; i >= 0; i--) if (dominates(v, frontier[i]!.v)) frontier.splice(i, 1);
    frontier.push({ v: [...v], members: [keep()], count: 1 });
  });

  const made = new Map<string, Candidate>();
  const candidate = (item: Kept): Candidate => {
    let c = made.get(item.id);
    if (!c) {
      c = makeCandidate(problem, item.id, engine.groupsOf(item.labels), prefs);
      made.set(item.id, c);
    }
    return c;
  };
  const order = rankingOrder(prefs, ranking);
  frontier.sort((a, b) => compareNumbers(a.v, b.v));
  return {
    enumerated: leaves,
    frontier: frontier.flatMap((e) => e.members.map(candidate)),
    frontierTiesCapped: frontier.some((e) => e.count > e.members.length),
    bestPerK: new Map([...best].sort((a, b) => a[0] - b[0]).map(([k, item]) => [k, candidate(item)])),
    top: top.map(candidate).sort(order),
  };
}
