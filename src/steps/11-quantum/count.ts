import type { Finding } from '../../contracts/finding.js';
import {
  type BestWithCount, type Candidate, type CharacteristicAnalysis, type CharacteristicConflict, type CharacteristicFacts, type CountCriterion, type CountOption, type CountProposal, type CountRecord,
  type CountSignals, DEFAULT_PREFERENCES, type OptionLabel, type Preferences, type QuantumProblem, type Ranking,
  SLIDE_RULES, type SlideRuleId,
} from './contract.js';
import {
  acceptability, axisVector, candidateId, canonicalGroups, characteristicsOf, cmp, compareNumbers, groupKey, hardConstraints, makeCandidate,
  rankingOrder, shapeIssues, taxedKey,
} from './costs.js';
import { finding, RULES } from './rules.js';
import { acceptableAnchors, bestByCount, type SolverOptions } from './solver.js';

// The quantum count (Studio `quantum_count.py`, step 6a): structural signals, validation of the LLM's
// count proposals (already parsed), the guard on each count, and the three options A/B/C built by code.
// Deviation from Studio (ADR 0006 point 5): `reconcile` applies the SYNC-cluster cap AND THEN the cautious
// cap (UNKNOWN edges counted as SYNC); `countChecks` warns about cutting UNKNOWN edges even when k is also
// above the SYNC bound; an option's `guardOk` is true only when its count passes `reconcile` unchanged.
// Characteristics first (Studio QUANTUM-COUNT-CH4@3): the count starts from the characteristic sets the components
// carry; where SYNC joins different sets the conflict is raised (STEP11-COUNT-RAISED), and options A/B/C always
// include the partition for the characteristic count, marked as not passing the guard when SYNC blocks it.
// Differences from Studio @3: a component without characteristics adds no set (it may join any quantum, as in
// `acceptability`); an option claims to satisfy the sets only when SYNC lets all of them be kept apart; every option
// carries the revised ranking's `acceptability`; the step-6 leader label can be pinned to one partition (`leaderGroups`).

const MAX_PROPOSALS = 4;
const RULE_IDS: readonly string[] = SLIDE_RULES.map((r) => r.id);
export const AXIS_LABELS = ['SYNC across boundaries', 'data store split', 'ASYNC kept together', 'characteristic spread', 'characteristic mix'] as const;
const OPTION_LABELS: readonly OptionLabel[] = ['A', 'B', 'C'];

/** Union-find clusters, ordered by first member's input order, members in input order (Studio `_clusters`). */
function clusters(ids: readonly string[], links: readonly (readonly string[])[]): string[][] {
  const parent = new Map(ids.map((id) => [id, id]));
  const root = (x: string): string => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  for (const members of links) for (const other of members.slice(1)) parent.set(root(other), root(members[0]!));
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const r = root(id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(id);
  }
  return [...groups.values()];
}

export { characteristicsOf };

/** Studio `signals`: deterministic facts the count must be consistent with. */
export function signals(problem: QuantumProblem): CountSignals {
  const ids = problem.components.map((c) => c.id);
  const mustLink = hardConstraints(problem).filter((r) => r.kind !== 'KEEP_APART').map((r) => r.components);
  const pairs = (mode: string) => problem.edges.filter((e) => e.mode === mode).map((e) => [e.source, e.target]);
  const sync = pairs('SYNC');
  const unknown = pairs('UNKNOWN');
  const syncClusters = clusters(ids, [...sync, ...mustLink]);
  const cautious = clusters(ids, [...sync, ...unknown, ...mustLink]);
  const traits = characteristicsOf(problem);
  const where = new Map(syncClusters.flatMap((cl, i) => cl.map((c) => [c, i] as const)));
  const bySet = new Map<string, { characteristics: string[]; components: string[] }>();
  for (const id of ids) {
    const key = JSON.stringify(traits.get(id));
    if (!bySet.has(key)) bySet.set(key, { characteristics: [...traits.get(id)!], components: [] });
    bySet.get(key)!.components.push(id);
  }
  return {
    syncClusters,
    maxQuantaWithoutCuttingSync: syncClusters.length,
    maxQuantaIfUnknownEdgesAreSync: cautious.length,
    clusterCharacteristics: syncClusters.map((cl) => [...new Set(cl.flatMap((c) => traits.get(c)!))].sort(cmp)),
    componentsByCharacteristicSet: [...bySet.values()],
    distinctComponentCharacteristicSets: bySet.size,
    dataStoreCount: problem.stores.length,
    storesSpanningClusters: problem.stores.filter((s) => new Set(s.members.map((m) => where.get(m))).size > 1).map((s) => s.id),
    keepApartPairs: problem.keepApart.length,
    minQuanta: problem.keepApart.length ? 2 : 1,
    edges: { SYNC: sync.length, ASYNC: problem.edges.filter((e) => e.mode === 'ASYNC').length, UNKNOWN: unknown.length },
  };
}

/**
 * The count to optimise for (ADR 0006 fix): cap at the SYNC-cluster bound, then at the cautious bound
 * (UNKNOWN counted as SYNC), then raise to the KEEP_APART minimum. A cap applies only when its bound is
 * at least the minimum. The reason names every step that changed k.
 */
export function reconcile(k: number, s: CountSignals): { guardedCount: number; guardReason: string } {
  const upper = s.maxQuantaWithoutCuttingSync;
  const cautious = s.maxQuantaIfUnknownEdgesAreSync;
  const lower = s.minQuanta;
  const reasons: string[] = [];
  let current = k;
  const subject = () => (reasons.length ? `k=${current}` : `The LLM chose ${k}, but it`);
  if (current > upper && upper >= lower) {
    reasons.push(`The LLM chose ${k}, but only ${upper} clusters are joined by SYNC edges or keep-together rules; by S69-DEFINITION use k=${upper}. To get more quanta, change the SYNC edge that would be cut to ASYNC in step 3.`);
    current = upper;
  }
  if (current > cautious && cautious >= lower) {
    reasons.push(`${subject()} still cuts an edge of UNKNOWN mode; an edge whose mode is not known is no basis for a split (S75-ASYNC-SPLIT), so use k=${cautious} (UNKNOWN counted as SYNC). Set those edges to ASYNC in step 3 if there is a basis.`);
    current = cautious;
  }
  if (current < lower) {
    reasons.push(`${subject()} is below the minimum: a KEEP_APART pair needs at least ${lower} quanta.`);
    current = lower;
  }
  return {
    guardedCount: current,
    guardReason: reasons.length ? reasons.join(' ') : "Keeps the LLM's k: consistent with the SYNC clusters and hard constraints.",
  };
}

const passesGuard = (k: number, s: CountSignals) => reconcile(k, s).guardedCount === k;

const DATABASE = /database|cơ sở dữ liệu|kho dữ liệu|\bdb\b/i;
/** A negated database claim ("no database", "does not have a database", "không có cơ sở dữ liệu") is not a claim. */
const NEGATED = /không có|chưa có|\b(?:no|none|not|without)\b|n't\b|does not have/i;

/** Studio `count_checks`: warnings on a proposed count (with the ADR fix, cutting UNKNOWN is warned even above the SYNC bound). */
export function countChecks(problem: QuantumProblem, k: number, criteria: readonly CountCriterion[], s: CountSignals): string[] {
  const checks: string[] = [];
  const upper = s.maxQuantaWithoutCuttingSync;
  const cautious = s.maxQuantaIfUnknownEdgesAreSync;
  if (k > upper) {
    checks.push(`k=${k} is larger than the number of SYNC clusters (${upper}): every split into k quanta cuts at least one SYNC call, against the quantum definition (S69-DEFINITION) unless that edge becomes ASYNC.`);
  }
  // Studio checks this only when k ≤ upper (elif); then k > cautious already implies cautious < upper.
  if (k > cautious && cautious < upper && s.edges.UNKNOWN) {
    checks.push(`k=${k} cuts an edge of UNKNOWN mode (${s.edges.UNKNOWN} edges of unknown mode); if they are SYNC there are only ${cautious} clusters. Confirm the mode in step 3 before splitting further.`);
  }
  if (k < s.minQuanta) checks.push(`k=${k} is below the minimum ${s.minQuanta} required by a KEEP_APART pair.`);
  // Two sets differ only when both are non-empty: a component without characteristics is free to join any quantum
  // (as in `characteristicFacts`; Studio also counts the empty group here).
  if (k === 1 && s.componentsByCharacteristicSet.filter((row) => row.characteristics.length).length > 1) {
    const differing = s.componentsByCharacteristicSet
      .map((row) => `${row.components.join(', ')}: ${row.characteristics.join(', ') || 'none'}`).join('; ');
    checks.push(`k=1 but the components have different characteristic sets (${differing}); S69-DIFFERING: consider an option with more quanta.`);
  }
  if (!problem.stores.length && criteria.some((row) => (row.ruleId === 'S72-OWN-DATA' || row.ruleId === 'S73-SHARED-DB')
    && DATABASE.test(row.assessment) && !NEGATED.test(row.assessment))) {
    checks.push('The problem declares no data store; the S72/S73 claim about a shared or own database has no basis in the input.');
  }
  const needsIds = new Set<string>(['S69-DEFINITION', 'S75-ASYNC-SPLIT', ...(problem.stores.length ? ['S72-OWN-DATA', 'S73-SHARED-DB'] : [])]);
  const bare = criteria.filter((row) => !row.evidenceIds.length && needsIds.has(row.ruleId)).map((row) => row.ruleId);
  if (bare.length) checks.push(`Criteria that need evidence from the input cite no id: ${bare.join(', ')}.`);
  return checks;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Studio `validate` on already-parsed LLM output `{proposals: [{quantumCount, criteria: [{ruleId, assessment,
 * evidenceIds}], rationale}]}`: the first 4 rows; out-of-range or repeated counts and proposals without a
 * criterion are dropped, unknown evidence ids are dropped; each kept count is guarded and checked.
 * `requirementIds` (and component, store and edge ids) are the citable evidence.
 */
export function validateCountProposals(problem: QuantumProblem, data: unknown, requirementIds: readonly string[] = []): { record: CountRecord; findings: Finding[] } {
  const s = signals(problem);
  const facts = characteristicFacts(problem);
  const findings: Finding[] = [];
  const rows = isRecord(data) && Array.isArray(data.proposals) ? data.proposals : [];
  const size = problem.components.length;
  const known = new Set([...problem.components.map((c) => c.id), ...problem.stores.map((x) => x.id), ...requirementIds, ...problem.edges.map((e) => e.id)]);
  const proposals: CountProposal[] = [];
  const seen = new Set<number>();
  rows.slice(0, MAX_PROPOSALS).forEach((row: unknown, i) => {
    const path = `/proposals/${i}`;
    const k = isRecord(row) ? row.quantumCount : undefined;
    if (typeof k !== 'number' || !Number.isInteger(k) || k < 1 || k > size) {
      findings.push(finding(RULES.COUNT_PROPOSAL_DROPPED, 'warning', path, `Dropped a proposal with quantumCount=${JSON.stringify(k) ?? 'undefined'} outside 1..${size}.`));
      return;
    }
    if (seen.has(k)) {
      findings.push(finding(RULES.COUNT_PROPOSAL_DROPPED, 'warning', path, `Dropped a proposal repeating k=${k}.`));
      return;
    }
    const criteria: CountCriterion[] = [];
    const items = isRecord(row) && Array.isArray(row.criteria) ? row.criteria : [];
    items.forEach((item: unknown, j) => {
      if (!isRecord(item) || !RULE_IDS.includes(item.ruleId as string) || !String(item.assessment ?? '').trim()) {
        findings.push(finding(RULES.COUNT_CRITERION_DROPPED, 'warning', `${path}/criteria/${j}`, 'Dropped a criterion that cites no given Chapter 4 rule.'));
        return;
      }
      const cited = (Array.isArray(item.evidenceIds) ? item.evidenceIds : []).filter((x): x is string => typeof x === 'string');
      const dropped = cited.filter((x) => !known.has(x));
      if (dropped.length) {
        findings.push(finding(RULES.COUNT_EVIDENCE_DROPPED, 'warning', `${path}/criteria/${j}/evidenceIds`, `${item.ruleId as string}: dropped evidence ids that do not exist: ${dropped.join(', ')}.`));
      }
      criteria.push({ ruleId: item.ruleId as SlideRuleId, assessment: String(item.assessment).slice(0, 240), evidenceIds: cited.filter((x) => known.has(x)) });
    });
    if (!criteria.length) {
      findings.push(finding(RULES.COUNT_PROPOSAL_DROPPED, 'warning', path, `Dropped the proposal k=${k}: no criterion cites a Chapter 4 rule.`));
      return;
    }
    seen.add(k);
    const { guardedCount, guardReason } = reconcile(k, s);
    if (guardedCount !== k) findings.push(finding(RULES.COUNT_GUARDED, 'info', path, guardReason));
    const checks = countChecks(problem, k, criteria, s);
    for (const check of checks) findings.push(finding(RULES.COUNT_CHECK, 'warning', path, check));
    const raised = countRaises(k, guardedCount, facts);
    for (const line of raised) findings.push(finding(RULES.COUNT_RAISED, 'warning', path, line));
    proposals.push({ llmCount: k, guardedCount, guardReason, criteria, rationale: String(isRecord(row) ? row.rationale ?? '' : '').slice(0, 400), checks, raised });
  });
  if (!proposals.length) findings.push(finding(RULES.COUNT_NO_PROPOSAL, 'warning', '/proposals', 'No count proposal is left after the checks; only the code counts make options.'));
  const { analysis, raised: disagreement } = checkAnalysis(isRecord(data) ? data.characteristicAnalysis : undefined, facts, known);
  const raised = [...conflictMessages(facts), ...disagreement];
  for (const line of raised) findings.push(finding(RULES.COUNT_RAISED, 'warning', '/characteristicAnalysis', line));
  return { record: { proposals, signals: s, characteristics: facts, analysis, raised }, findings };
}

const delta = (base: readonly number[], other: readonly number[]): string[] =>
  AXIS_LABELS.flatMap((label, i) => (base[i] === other[i] ? [] : [`${label} ${other[i]! - base[i]! > 0 ? '+' : ''}${other[i]! - base[i]!}`]));
export { delta as axisDelta };

interface PoolEntry { candidate: Candidate; status: BestWithCount['status']; sources: string[]; llm: CountProposal | null; guardOk: boolean }

const LEADER = 'Solver: step 6 leading partition';

export interface ThreeOptionsExtras {
  best?: (k: number) => BestWithCount;
  /**
   * The partition step 6 shows as leader (revised ranking). When given, the leader label goes to exactly these groups
   * instead of the best partition with `leaderCount` quanta, which can be another partition with the same k. Not in Studio.
   */
  leaderGroups?: readonly (readonly string[])[];
  /** Partitions an unacceptable option may give way to (the round's feasible candidates). Not in Studio. */
  alternatives?: readonly Candidate[];
}

/**
 * Studio `three_options`: the best partition for each guarded LLM count and for the code's own counts
 * (SYNC clusters, cautious clusters, the step-6 leader), cheapest first by `ranking_key`, at least one
 * LLM count kept; when the guard collapses the counts, the LLM's own counts and the neighbours of the
 * cheapest fill up to three, marked as not passing the guard. `guardOk` is about the count only; whether the
 * partition itself is acceptable (no SYNC cut, no avoidable characteristic mix) is in `acceptability`. An unacceptable
 * option gives way to an acceptable partition with the same k when one is known (`acceptableFirst`); otherwise it is
 * kept for the reviewer to see, after the acceptable ones (`preferredOption` picks the default).
 */
export function threeOptions(
  problem: QuantumProblem, record: CountRecord, prefs: Preferences = DEFAULT_PREFERENCES, names: Record<string, string> = {},
  ranking: Ranking = 'SYNC_FIRST', leaderCount: number | null = null, options: SolverOptions & ThreeOptionsExtras = {},
): CountOption[] {
  const s = record.signals;
  const size = problem.components.length;
  const best = options.best ?? bestByCount(problem, prefs, ranking, options);
  const order = rankingOrder(prefs, ranking);
  const sources = new Map<number, string[]>();
  const llmRows = new Map<number, CountProposal>();
  const label = (k: number, text: string) => {
    if (!sources.has(k)) sources.set(k, []);
    if (!sources.get(k)!.includes(text)) sources.get(k)!.push(text);
  };
  for (const row of record.proposals) {
    const k = row.guardedCount;
    if (!sources.has(k)) sources.set(k, []);
    sources.get(k)!.push(`LLM k=${row.llmCount}${k === row.llmCount ? '' : ` → guard k=${k}`}`);
    if (!llmRows.has(k)) llmRows.set(k, row);
  }
  const facts = record.characteristics ?? characteristicFacts(problem);
  const needed = facts.quantaNeeded;
  // The count fits the bounds, and SYNC lets every set be kept apart. The number of SYNC clusters alone is not enough:
  // a conflict inside one cluster leaves two sets in one quantum however many other clusters there are.
  const withinBounds = needed <= Math.min(s.maxQuantaWithoutCuttingSync, s.maxQuantaIfUnknownEdgesAreSync);
  const charFits = withinBounds && needed <= facts.quantaReachable;
  const CHAR = 'characteristic set';
  const charText = `${needed} ${CHAR}${needed === 1 ? '' : 's'} to satisfy`;
  // The leader of the revised ranking, when it is not the best partition of its count, gets its own pool entry below.
  const pinned = options.leaderGroups && !shapeIssues(problem, options.leaderGroups).length ? canonicalGroups(options.leaderGroups) : null;
  const pinnedIsBest = !!pinned && groupKey(best(pinned.length).candidate?.groups ?? []) === groupKey(pinned);
  for (const [k, text] of [
    [charFits ? needed : null, `Code: ${charText}`],
    [s.maxQuantaWithoutCuttingSync, 'Code: number of SYNC clusters'],
    [s.maxQuantaIfUnknownEdgesAreSync, 'Code: number of clusters if UNKNOWN edges are SYNC'],
    [pinned ? (pinnedIsBest ? pinned.length : null) : leaderCount, LEADER],
  ] as const) if (k && k >= 1 && k <= size) label(k, text);

  const pool = new Map<string, PoolEntry>();
  const put = ({ candidate, status }: BestWithCount, origin: readonly string[], llm: CountProposal | null, guardOk: boolean) => {
    if (!candidate) return;
    const key = groupKey(candidate.groups);
    if (!pool.has(key)) pool.set(key, { candidate, status, sources: [], llm: null, guardOk });
    const entry = pool.get(key)!;
    entry.sources.push(...origin.filter((o) => !entry.sources.includes(o)));
    entry.llm ??= llm;
    entry.guardOk ||= guardOk;
  };
  const add = (k: number, origin: readonly string[], llm: CountProposal | null, guardOk: boolean) => put(best(k), origin, llm, guardOk);
  for (const [k, origin] of sources) add(k, origin, llmRows.get(k) ?? null, passesGuard(k, s));
  // The characteristic count cannot be satisfied: still show its partition, without the claim that it satisfies the sets.
  if (!charFits && needed >= 1 && needed <= size) {
    if (!withinBounds) add(needed, [`Code: ${charText} (cuts SYNC/UNKNOWN, did not pass the guard)`], null, false);
    else add(needed, [`Code: ${needed} ${CHAR}s, SYNC lets only ${facts.quantaReachable} be kept apart (a quantum still mixes sets)`], null, passesGuard(needed, s));
  }
  // Not proved best for its count by the cost ranking, hence SEARCH_FEASIBLE; the id is the search-independent one.
  if (pinned && !pinnedIsBest) {
    put({ candidate: makeCandidate(problem, candidateId(pinned), pinned, prefs), status: 'SEARCH_FEASIBLE' }, [LEADER], null, passesGuard(pinned.length, s));
  }
  const byRank = (entries: PoolEntry[]) => [...entries].sort((a, b) => order(a.candidate, b.candidate));
  const ordered = byRank([...pool.values()]);
  const must = [ordered.find((e) => e.sources.some((x) => x.includes(CHAR))), ordered.find((e) => e.llm)].filter((e): e is PoolEntry => !!e);
  const picked = new Set(must);
  for (const e of ordered) if (picked.size < 3) picked.add(e);
  // In ranking order (ties keep the pool order, as Studio): the characteristic count and an LLM count are always kept.
  let chosen = ordered.filter((e) => picked.has(e));
  if (chosen.length < 3) {
    const extra: [number, CountProposal | null][] = record.proposals.filter((r) => r.llmCount !== r.guardedCount).map((r) => [r.llmCount, r]);
    const baseK = chosen[0]?.candidate.groups.length ?? 1;
    for (const k of [baseK + 1, baseK + 2, baseK - 1]) if (k >= 1 && k <= size) extra.push([k, null]);
    for (const [k, row] of extra) {
      if (chosen.length >= 3) break;
      if (!row && chosen.some((e) => e.candidate.groups.length === k)) continue;
      add(k, [row ? `LLM k=${k} (did not pass the guard)` : `Code: k=${k} for comparison (did not pass the guard)`], row, false);
      const rest = [...pool.values()].filter((e) => !chosen.includes(e));
      chosen = [...chosen, ...byRank(rest).slice(0, 3 - chosen.length)];
    }
  }
  chosen = acceptableFirst(problem, chosen, prefs, ranking, options.alternatives ?? []);
  const base = chosen[0]?.candidate.vector;
  return chosen.map((entry, i) => {
    const c = entry.candidate;
    const groups = canonicalGroups(c.groups);
    const verdict = acceptability(problem, groups, prefs, c.score);
    const changes = delta(base!, c.vector);
    const option = OPTION_LABELS[i]!;
    const tradeoff = (option === 'A' ? 'Cheapest by the cost function among the three options.'
      : changes.length ? `Compared with A: ${changes.join(', ')}.` : 'Same cost as A; only the number of quanta differs (S40, S19).')
      + (entry.guardOk ? '' : ' Does not pass the quantum-count guard: it cuts a SYNC/UNKNOWN call (S69, S75).')
      + (verdict.acceptable ? '' : ` Unacceptable: ${verdict.violations.filter((v) => v.unacceptable).map((v) => `${v.kind} ${v.subject}`).join('; ')}; no acceptable partition has k=${c.groups.length}.`);
    return {
      option, k: c.groups.length, id: c.id.slice(0, 80), groups, groupNames: groups.map((g) => g.map((id) => names[id] ?? id)),
      score: c.score, vector: axisVector(c.vector), status: entry.status, sources: entry.sources, guardOk: entry.guardOk,
      llmRationale: entry.llm?.rationale ?? null, criteria: entry.llm?.criteria ?? [], checks: entry.llm?.checks ?? [], tradeoff,
      acceptability: verdict,
    };
  });
}

/**
 * The option a selection starts from: the first one that is acceptable and whose count passes the guard; when there
 * is none (or the options were recorded before they carried `acceptability`), option A as before.
 */
export const preferredOption = <T extends Pick<CountOption, 'guardOk' | 'acceptability'>>(options: readonly T[]): T | undefined =>
  options.find((o) => o.guardOk && o.acceptability?.acceptable === true) ?? options[0];

/**
 * Revised Pareto on the count options: an unacceptable option (SYNC cut, avoidable characteristic mix) gives way to the
 * best acceptable partition with the same k among `alternatives` and the acceptable anchors, if one exists and is not
 * already an option; then acceptable options come first (ties keep their order).
 */
function acceptableFirst(problem: QuantumProblem, chosen: PoolEntry[], prefs: Preferences, ranking: Ranking, alternatives: readonly Candidate[]): PoolEntry[] {
  const anchors = acceptableAnchors(problem).map((g) => makeCandidate(problem, candidateId(g), g, prefs));
  const rated = [...alternatives, ...anchors].map((c) => ({ c, a: acceptability(problem, c.groups, prefs, c.score) })).filter((x) => x.a.acceptable);
  const taken = new Set(chosen.map((e) => groupKey(e.candidate.groups)));
  const out = chosen.map((entry) => {
    const old = entry.candidate;
    const verdict = acceptability(problem, old.groups, prefs, old.score);
    if (verdict.acceptable) return { entry, ok: true };
    const k = old.groups.length;
    const alt = rated.filter((x) => x.c.groups.length === k && !taken.has(groupKey(x.c.groups)))
      .sort((x, y) => compareNumbers(taxedKey(x.c.vector, k, x.a, ranking), taxedKey(y.c.vector, k, y.a, ranking)) || cmp(x.c.id, y.c.id))[0];
    if (!alt) return { entry, ok: false };
    taken.add(groupKey(alt.c.groups));
    const why = verdict.violations.filter((v) => v.unacceptable).map((v) => `${v.kind} ${v.subject}`).join('; ');
    return {
      entry: { ...entry, candidate: alt.c, status: 'SEARCH_FEASIBLE' as const, sources: [...entry.sources, `Code: best acceptable partition with k=${k} (replaces ${old.id.slice(0, 40)}: ${why})`] },
      ok: true,
    };
  });
  return [...out.filter((x) => x.ok), ...out.filter((x) => !x.ok)].map((x) => x.entry);
}

// ---------------------------------------------------------------- characteristics first (Studio `quantum_characteristics.py`)

/**
 * Characteristics first, SYNC second. A quantum is the scope of one set of characteristics (S69-SCOPE) and
 * differing sets need separate quanta (S69-DIFFERING), so the count starts from the distinct sets the components
 * carry. SYNC coupling (S69-DEFINITION) then decides whether that split is possible: a SYNC cluster joining
 * components with different sets blocks it. That conflict is raised, never settled silently.
 */
export function characteristicFacts(problem: QuantumProblem): CharacteristicFacts {
  const s = signals(problem);
  const traits = characteristicsOf(problem);
  // '' for a component without characteristics: it adds no set and may join any quantum, as `clusterSets` and
  // `acceptability` in costs.ts treat it (Studio @3 counts the empty set as one more set to keep apart).
  const key = (id: string) => traits.get(id)!.join(' | ');
  const keysOf = (ids: readonly string[]) => [...new Set(ids.map(key).filter(Boolean))];
  const setKeys = keysOf(problem.components.map((c) => c.id));
  const joined = clusters(setKeys, s.syncClusters.map(keysOf));
  const conflicts: CharacteristicConflict[] = [];
  for (const cluster of s.syncClusters) {
    if (keysOf(cluster).length < 2) continue;
    const inside = new Set(cluster);
    const sets = new Map<string, { characteristics: string[]; components: string[] }>();
    for (const id of cluster) {
      if (!key(id)) continue;
      if (!sets.has(key(id))) sets.set(key(id), { characteristics: [...traits.get(id)!], components: [] });
      sets.get(key(id))!.components.push(id);
    }
    const direct: string[] = [];
    const other: string[] = [];
    for (const e of problem.edges) {
      if (!inside.has(e.source) || !inside.has(e.target) || (e.mode !== 'SYNC' && !e.localTransaction)) continue;
      (keysOf([e.source, e.target]).length > 1 ? direct : other).push(e.localTransaction ? `${e.id} (local transaction)` : e.id);
    }
    for (const st of problem.stores) {
      if (st.policy !== 'KEEP_SHARED' || st.members.length < 2 || !st.members.every((m) => inside.has(m))) continue;
      (keysOf(st.members).length > 1 ? direct : other).push(`${st.id} (kept shared)`);
    }
    conflicts.push({ components: cluster, sets: [...sets.values()], links: [...direct, ...other], directLinks: direct.length });
  }
  // With components there is at least one quantum to satisfy, also when none carries a characteristic.
  const floor = problem.components.length ? 1 : 0;
  return { quantaNeeded: Math.max(setKeys.length, floor), quantaReachable: Math.max(joined.length, floor), conflicts };
}

const setLabel = (characteristics: readonly string[]) => characteristics.join(', ') || 'no characteristic';

/** One raised line per conflict: which sets SYNC forces together, through which links, and the two ways out. */
export function conflictMessages(facts: CharacteristicFacts): string[] {
  return facts.conflicts.map((row) => {
    const sets = row.sets.map((x) => `${x.components.join(', ')} (${setLabel(x.characteristics)})`).join('; ');
    const links = row.links.slice(0, 8).join(', ') || 'keep-together rules';
    return `Characteristics vs SYNC: ${sets} need separate quanta (S69-DIFFERING) but are joined through ${links}, so they must share one quantum (S69-DEFINITION). To split: make those links ASYNC and split the data (S75-ASYNC-SPLIT); otherwise one quantum must satisfy the union of the sets.`;
  });
}

/** Per proposed count: does it reach the number of characteristic sets, and if not, is SYNC the reason? */
export function countRaises(k: number, guarded: number, facts: CharacteristicFacts): string[] {
  const { quantaNeeded: needed, quantaReachable: reachable } = facts;
  const raised: string[] = [];
  if (k < needed) raised.push(`k=${k} is below the ${needed} characteristic sets to satisfy (S69-DIFFERING): at least one quantum must carry two sets.`);
  if (guarded < k && guarded < needed) {
    raised.push(`The guard lowers k=${k} to ${guarded} because of SYNC, below the ${needed} characteristic sets: SYNC blocks the split by characteristics.`);
  } else if (k >= needed && needed > reachable) {
    raised.push(`k=${k} covers the ${needed} characteristic sets, but SYNC lets them be kept apart in only ${reachable} groups; a quantum still mixes sets.`);
  }
  return raised;
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** The LLM's own characteristics-first reading, compared with the code's facts; a disagreement is raised. */
export function checkAnalysis(raw: unknown, facts: CharacteristicFacts, known: ReadonlySet<string>): { analysis: CharacteristicAnalysis | null; raised: string[] } {
  if (!isRecord(raw)) return { analysis: null, raised: ['The LLM gave no characteristic analysis: it is not known whether it weighed the characteristic sets before SYNC.'] };
  const blocked = facts.conflicts.length > 0;
  const sets = raw.characteristicSetsNeeded;
  const analysis: CharacteristicAnalysis = {
    characteristicSetsNeeded: isInt(sets) ? sets : null,
    syncBlocksSplit: typeof raw.syncBlocksSplit === 'boolean' ? raw.syncBlocksSplit : null,
    explanation: String(raw.explanation ?? '').slice(0, 400),
    evidenceIds: (Array.isArray(raw.evidenceIds) ? raw.evidenceIds : []).filter((x): x is string => typeof x === 'string' && known.has(x)).slice(0, 8),
  };
  const raised: string[] = [];
  if (analysis.characteristicSetsNeeded !== facts.quantaNeeded) {
    raised.push(`The LLM counts ${analysis.characteristicSetsNeeded ?? 'no'} characteristic sets to satisfy; the code counts ${facts.quantaNeeded} (components by characteristic set; a component without characteristics adds none).`);
  }
  if (analysis.syncBlocksSplit !== null && analysis.syncBlocksSplit !== blocked) {
    raised.push(blocked
      ? 'The LLM misses a conflict: SYNC joins components with different characteristic sets.'
      : 'The LLM says SYNC blocks the split by characteristics, but no SYNC cluster mixes two characteristic sets.');
  }
  return { analysis, raised };
}
