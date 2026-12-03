import type { Finding } from '../../contracts/finding.js';
import {
  type BestWithCount, type Candidate, type CountCriterion, type CountOption, type CountProposal, type CountRecord,
  type CountSignals, DEFAULT_PREFERENCES, type OptionLabel, type Preferences, type QuantumProblem, type Ranking,
  SLIDE_RULES, type SlideRuleId,
} from './contract.js';
import { axisVector, canonicalGroups, cmp, hardConstraints, rankingOrder } from './costs.js';
import { finding, RULES } from './rules.js';
import { bestByCount, type SolverOptions } from './solver.js';

// The quantum count (Studio `quantum_count.py`, step 6a): structural signals, validation of the LLM's
// count proposals (already parsed), the guard on each count, and the three options A/B/C built by code.
// Deviation from Studio (ADR 0006 point 5): `reconcile` applies the SYNC-cluster cap AND THEN the cautious
// cap (UNKNOWN edges counted as SYNC); `countChecks` warns about cutting UNKNOWN edges even when k is also
// above the SYNC bound; an option's `guardOk` is true only when its count passes `reconcile` unchanged.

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

/** Component → characteristic names: distinct labels with the `" · <id>"` suffix dropped, sorted (Studio `characteristics_of`). */
export function characteristicsOf(problem: QuantumProblem): Map<string, string[]> {
  return new Map(problem.components.map((c) => [c.id, [...new Set((problem.labels[c.id] ?? []).map((l) => l.split(' · ')[0]!))].sort(cmp)]));
}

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
  if (k === 1 && s.distinctComponentCharacteristicSets > 1) {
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
    proposals.push({ llmCount: k, guardedCount, guardReason, criteria, rationale: String(isRecord(row) ? row.rationale ?? '' : '').slice(0, 400), checks });
  });
  if (!proposals.length) findings.push(finding(RULES.COUNT_NO_PROPOSAL, 'warning', '/proposals', 'No count proposal is left after the checks; only the code counts make options.'));
  return { record: { proposals, signals: s }, findings };
}

const delta = (base: readonly number[], other: readonly number[]): string[] =>
  AXIS_LABELS.flatMap((label, i) => (base[i] === other[i] ? [] : [`${label} ${other[i]! - base[i]! > 0 ? '+' : ''}${other[i]! - base[i]!}`]));
export { delta as axisDelta };

interface PoolEntry { candidate: Candidate; status: BestWithCount['status']; sources: string[]; llm: CountProposal | null; guardOk: boolean }

/**
 * Studio `three_options`: the best partition for each guarded LLM count and for the code's own counts
 * (SYNC clusters, cautious clusters, the step-6 leader), cheapest first by `ranking_key`, at least one
 * LLM count kept; when the guard collapses the counts, the LLM's own counts and the neighbours of the
 * cheapest fill up to three, marked as not passing the guard.
 */
export function threeOptions(
  problem: QuantumProblem, record: CountRecord, prefs: Preferences = DEFAULT_PREFERENCES, names: Record<string, string> = {},
  ranking: Ranking = 'SYNC_FIRST', leaderCount: number | null = null, options: SolverOptions & { best?: (k: number) => BestWithCount } = {},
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
  for (const [k, text] of [
    [s.maxQuantaWithoutCuttingSync, 'Code: number of SYNC clusters'],
    [s.maxQuantaIfUnknownEdgesAreSync, 'Code: number of clusters if UNKNOWN edges are SYNC'],
    [leaderCount, 'Solver: step 6 leading partition'],
  ] as const) if (k && k >= 1 && k <= size) label(k, text);

  const pool = new Map<string, PoolEntry>();
  const add = (k: number, origin: readonly string[], llm: CountProposal | null, guardOk: boolean) => {
    const { candidate, status } = best(k);
    if (!candidate) return;
    const key = JSON.stringify(canonicalGroups(candidate.groups));
    if (!pool.has(key)) pool.set(key, { candidate, status, sources: [], llm: null, guardOk });
    const entry = pool.get(key)!;
    entry.sources.push(...origin.filter((o) => !entry.sources.includes(o)));
    entry.llm ??= llm;
    entry.guardOk ||= guardOk;
  };
  for (const [k, origin] of sources) add(k, origin, llmRows.get(k) ?? null, passesGuard(k, s));
  const byRank = (entries: PoolEntry[]) => [...entries].sort((a, b) => order(a.candidate, b.candidate));
  const ordered = byRank([...pool.values()]);
  let chosen = ordered.slice(0, 3);
  const withLlm = ordered.find((e) => e.llm);
  if (!chosen.some((e) => e.llm) && withLlm) chosen = [...chosen.slice(0, 2), withLlm];
  if (chosen.length < 3) {
    const extra: [number, CountProposal | null][] = record.proposals.filter((r) => r.llmCount !== r.guardedCount).map((r) => [r.llmCount, r]);
    const baseK = chosen[0]?.candidate.groups.length ?? 1;
    for (const k of [baseK + 1, baseK + 2, baseK - 1]) if (k >= 1 && k <= size) extra.push([k, null]);
    for (const [k, row] of extra) {
      if (chosen.length >= 3) break;
      add(k, [row ? `LLM k=${k} (did not pass the guard)` : `Code: k=${k} for comparison (did not pass the guard)`], row, false);
      const rest = [...pool.values()].filter((e) => !chosen.includes(e));
      chosen = [...chosen, ...byRank(rest).slice(0, 3 - chosen.length)];
    }
  }
  const base = chosen[0]?.candidate.vector;
  return chosen.map((entry, i) => {
    const c = entry.candidate;
    const changes = delta(base!, c.vector);
    const option = OPTION_LABELS[i]!;
    const groups = canonicalGroups(c.groups);
    const tradeoff = (option === 'A' ? 'Cheapest by the cost function among the three options.'
      : changes.length ? `Compared with A: ${changes.join(', ')}.` : 'Same cost as A; only the number of quanta differs (S40, S19).')
      + (entry.guardOk ? '' : ' Does not pass the quantum-count guard: it cuts a SYNC/UNKNOWN call (S69, S75).');
    return {
      option, k: c.groups.length, id: c.id.slice(0, 80), groups, groupNames: groups.map((g) => g.map((id) => names[id] ?? id)),
      score: c.score, vector: axisVector(c.vector), status: entry.status, sources: entry.sources, guardOk: entry.guardOk,
      llmRationale: entry.llm?.rationale ?? null, criteria: entry.llm?.criteria ?? [], checks: entry.llm?.checks ?? [], tradeoff,
    };
  });
}
