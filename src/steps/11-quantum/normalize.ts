import type { Finding } from '../../contracts/finding.js';
import {
  type EdgeMode, type InterfaceKind, QuantumProblem, type QuantumProblemInput, type StoreDuty, type SurfaceBasis, type SurfacesRecord,
  UNKNOWN_OWNER, type UserInterface,
} from './contract.js';
import { finding, RULES } from './rules.js';

// Record-level clean-up of a QuantumProblem before the solver sees it. The pipeline builds the
// problem from code, so a bad reference is a bug upstream; the record is dropped with a finding
// instead of failing the stage. Shape errors (Zod) still throw: there is nothing to solve.

const drop = (path: string, message: string, recordId?: string): Finding =>
  finding(RULES.PROBLEM_REFERENCE, 'warning', path, message, recordId);

export function normalizeProblem(input: QuantumProblemInput): { problem: QuantumProblem; findings: Finding[] } {
  const raw = QuantumProblem.parse(input);
  const findings: Finding[] = [];

  const seen = new Set<string>();
  const components = raw.components.filter((c, i) => {
    if (seen.has(c.id)) {
      findings.push(drop(`/components/${i}`, `Component ${c.id} repeats an earlier id and is dropped.`, c.id));
      return false;
    }
    seen.add(c.id);
    return true;
  });
  const known = (id: string) => seen.has(id);

  const edgeIds = new Set<string>();
  const pairs = new Set<string>();
  const edges = raw.edges.flatMap((e, i) => {
    const path = `/edges/${i}`;
    if (!known(e.source) || !known(e.target)) {
      findings.push(drop(path, `Edge ${e.id} names a component that does not exist and is dropped.`, e.id));
      return [];
    }
    if (e.source === e.target) {
      findings.push(drop(path, `Edge ${e.id} links ${e.source} to itself and is dropped.`, e.id));
      return [];
    }
    const pair = JSON.stringify([e.source, e.target]);
    if (edgeIds.has(e.id) || pairs.has(pair)) {
      findings.push(drop(path, `Edge ${e.id} repeats an earlier edge id or ${e.source} → ${e.target} pair and is dropped.`, e.id));
      return [];
    }
    edgeIds.add(e.id);
    pairs.add(pair);
    if (e.localTransaction && e.mode !== 'SYNC') {
      findings.push(drop(`${path}/localTransaction`, `Edge ${e.id} is ${e.mode}; a local transaction needs SYNC, so the flag is cleared.`, e.id));
      return [{ ...e, localTransaction: false }];
    }
    return [e];
  });

  const storeIds = new Set<string>();
  const stores = raw.stores.flatMap((s, i) => {
    const path = `/stores/${i}`;
    if (storeIds.has(s.id)) {
      findings.push(drop(path, `Store ${s.id} repeats an earlier id and is dropped.`, s.id));
      return [];
    }
    const members = [...new Set(s.members)];
    const unknown = members.filter((m) => !known(m));
    if (unknown.length) findings.push(drop(`${path}/members`, `Store ${s.id} names unknown components ${unknown.join(', ')}; they are dropped.`, s.id));
    const kept = members.filter(known);
    if (!kept.length) {
      findings.push(drop(path, `Store ${s.id} has no known member left and is dropped.`, s.id));
      return [];
    }
    storeIds.add(s.id);
    return [{ ...s, members: kept }];
  });

  const apart = new Set<string>();
  const keepApart = raw.keepApart.filter((p, i) => {
    const key = JSON.stringify([p.left, p.right].sort());
    const ok = known(p.left) && known(p.right) && p.left !== p.right && !apart.has(key);
    if (!ok) findings.push(drop(`/keepApart/${i}`, `KEEP_APART ${p.left}/${p.right} needs two distinct known components, not repeated; it is dropped.`));
    else apart.add(key);
    return ok;
  });

  const labels: Record<string, string[]> = {};
  for (const [id, list] of Object.entries(raw.labels)) {
    if (!known(id)) {
      findings.push(drop(`/labels/${id}`, `Labels name component ${id}, which does not exist; they are dropped.`, id));
      continue;
    }
    labels[id] = [...new Set(list)];
  }

  return { problem: { components, edges, stores, keepApart, labels }, findings };
}

// ---------------------------------------------------------------- LLM answers (step.ts)
// Tolerant fixes applied to one raw LLM record before the checks. Never throw, never mutate; what they
// do not understand is passed on (or reported in `issues`) for the checks to decide.

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null && !Array.isArray(raw);

/** Exact match first, then the first known id equal ignoring case and surrounding spaces, else the trimmed text. */
function canonical(text: string, known: readonly string[]): string {
  const trimmed = text.trim();
  return known.find((k) => k === trimmed) ?? known.find((k) => k.toLowerCase() === trimmed.toLowerCase()) ?? trimmed;
}

/** Missing/null → []; one string → [string]; strings trimmed, known spelling, empty and repeated ones dropped; non-strings dropped. */
function idList(value: unknown, known: readonly string[]): string[] {
  const list = value === undefined || value === null ? [] : typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const member of list) {
    if (typeof member !== 'string') continue;
    const id = canonical(member, known);
    if (id !== '' && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Trimmed text; missing, empty or non-string → null. */
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** First present field among camelCase and snake_case spellings. */
const field = (raw: Record<string, unknown>, ...names: string[]): unknown => names.map((n) => raw[n]).find((v) => v !== undefined);

/** "Q2", "q2", "2", "Quantum 2", 2 → 2; anything else → null. */
export function quantumNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 ? value : null;
  if (typeof value !== 'string') return null;
  const m = /^\s*(?:q(?:uantum)?\s*[-_#]?\s*)?(\d+)\s*$/i.exec(value);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 ? n : null;
}

export interface PartitionKnown {
  componentIds: readonly string[];
  evidenceIds: readonly string[];
  /** SYNC cluster id (`S<n>`) → its components; an assignment naming a cluster places all of them. */
  clusters?: Readonly<Record<string, readonly string[]>>;
}

export interface NormalizedPartition {
  /** Groups by quantum number, members in assignment order. Unknown component ids are kept for the shape check to report. */
  groups: string[][];
  title: string | null;
  rationale: string | null;
  tradeoff: string | null;
  evidenceIds: string[];
  /** Cited ids that are not in the input; left out of `evidenceIds`. */
  droppedEvidence: string[];
  /** Assignments that could not be read; their component is left out, so the shape check also reports it missing. */
  issues: string[];
}

/**
 * One partition candidate: assignments `[{clusterId, quantum}]` → groups, each SYNC cluster expanded to its
 * components (an unknown cluster id is an issue). `[{componentId, quantum}]` is read too. Component ids get their known
 * spelling; a repeated (component, quantum) pair counts once, the same component in two quanta stays in both
 * (the shape check reports it). A model that answers `groups` (nested lists) instead is read too.
 */
export function normalizePartitionCandidate(raw: unknown, known: PartitionKnown): NormalizedPartition {
  const out: NormalizedPartition = { groups: [], title: null, rationale: null, tradeoff: null, evidenceIds: [], droppedEvidence: [], issues: [] };
  if (!isRecord(raw)) {
    out.issues.push('The candidate is not an object.');
    return out;
  }
  out.title = text(raw.title);
  out.rationale = text(raw.rationale);
  out.tradeoff = text(raw.tradeoff);
  const cited = idList(field(raw, 'evidenceIds', 'evidence_ids'), known.evidenceIds);
  out.evidenceIds = cited.filter((id) => known.evidenceIds.includes(id));
  out.droppedEvidence = cited.filter((id) => !known.evidenceIds.includes(id));

  const byQuantum = new Map<number, string[]>();
  const put = (n: number, component: string) => {
    if (!byQuantum.has(n)) byQuantum.set(n, []);
    if (!byQuantum.get(n)!.includes(component)) byQuantum.get(n)!.push(component);
  };
  const assignments = field(raw, 'assignments');
  const groups = field(raw, 'groups');
  if (Array.isArray(assignments)) {
    assignments.forEach((a, i) => {
      const cluster = isRecord(a) ? field(a, 'clusterId', 'cluster_id', 'cluster') : undefined;
      const quantum = isRecord(a) ? field(a, 'quantum', 'quantumId', 'quantum_id') : undefined;
      if (typeof cluster === 'string' && cluster.trim() !== '') {
        const key = cluster.trim().toUpperCase();
        const members = known.clusters?.[key];
        const n = quantumNumber(quantum);
        if (!members) out.issues.push(`Assignment ${i + 1} names an unknown SYNC cluster ${JSON.stringify(cluster)}.`);
        else if (n === null) out.issues.push(`Assignment of ${key} names no quantum (${JSON.stringify(quantum ?? null)}).`);
        else members.forEach((id) => put(n, id));
        return;
      }
      const component = isRecord(a) ? field(a, 'componentId', 'component_id', 'component') : undefined;
      if (typeof component !== 'string' || component.trim() === '') {
        out.issues.push(`Assignment ${i + 1} names no component.`);
        return;
      }
      const id = canonical(component, known.componentIds);
      const n = quantumNumber(quantum);
      if (n === null) {
        out.issues.push(`Assignment of ${id} names no quantum (${JSON.stringify(quantum ?? null)}).`);
        return;
      }
      put(n, id);
    });
  } else if (Array.isArray(groups)) {
    groups.forEach((g, i) => idList(g, known.componentIds).forEach((id) => put(i + 1, id)));
  } else {
    out.issues.push('The candidate has no assignments.');
  }
  out.groups = [...byQuantum.entries()].sort(([a], [b]) => a - b).map(([, members]) => members);
  return out;
}

/** A count: an integer, or a string holding exactly one integer ("2", " 3 ", "k=2", "2 quanta"); otherwise passed on unchanged. */
export function countValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const m = /^\D*?(\d+)\D*$/.exec(value);
  return m ? Number(m[1]) : value;
}

/** Rule id spelling: trimmed, upper case, spaces and underscores as hyphens (" s69_definition " → "S69-DEFINITION"). */
const ruleId = (value: unknown): unknown => (typeof value === 'string' ? value.trim().toUpperCase().replace(/[\s_]+/g, '-') : value);

/**
 * The count answer in the shape `validateCountProposals` reads: `{proposals: [{quantumCount: number, criteria:
 * [{ruleId, assessment, evidenceIds}], rationale}]}`. Snake_case keys are read too; evidence ids get their known
 * spelling (unknown ones are left for the validator to drop with a finding). No `proposals` list → `[]`.
 */
export function normalizeCountAnswer(data: unknown, known: { evidenceIds: readonly string[] }): { proposals: unknown[]; characteristicAnalysis?: unknown } {
  const rows = isRecord(data) && Array.isArray(data.proposals) ? data.proposals : [];
  const analysis = isRecord(data) ? field(data, 'characteristicAnalysis', 'characteristic_analysis') : undefined;
  const yesNo = (v: unknown) => (typeof v === 'boolean' ? v : typeof v === 'string' && /^(yes|true)$/i.test(v.trim()) ? true : typeof v === 'string' && /^(no|false)$/i.test(v.trim()) ? false : null);
  return {
    ...(isRecord(analysis) ? { characteristicAnalysis: {
      characteristicSetsNeeded: countValue(field(analysis, 'characteristicSetsNeeded', 'characteristic_sets_needed')),
      syncBlocksSplit: yesNo(field(analysis, 'syncBlocksSplit', 'sync_blocks_split')),
      explanation: text(analysis.explanation) ?? '',
      evidenceIds: idList(field(analysis, 'evidenceIds', 'evidence_ids'), known.evidenceIds),
    } } : {}),
    proposals: rows.map((row) => {
      if (!isRecord(row)) return row;
      const criteria = field(row, 'criteria');
      return {
        quantumCount: countValue(field(row, 'quantumCount', 'quantum_count')),
        criteria: Array.isArray(criteria)
          ? criteria.map((c) => (isRecord(c)
            ? { ruleId: ruleId(field(c, 'ruleId', 'rule_id')), assessment: text(c.assessment) ?? '', evidenceIds: idList(field(c, 'evidenceIds', 'evidence_ids'), known.evidenceIds) }
            : c))
          : [],
        rationale: text(row.rationale) ?? '',
      };
    }),
  };
}

// ---------------------------------------------------------------- the surfaces answer

export interface SurfacesKnown {
  componentIds: readonly string[]; storeIds: readonly string[]; actors: readonly string[]; evidenceIds: readonly string[];
  /** The requirement ids among `evidenceIds`; only a cited requirement supports an `explicit` interface. */
  requirementIds: readonly string[];
}

const KIND_ALIASES: Record<string, InterfaceKind> = {
  web: 'web', website: 'web', web_app: 'web', webapp: 'web', spa: 'web', browser: 'web',
  mobile: 'mobile', mobile_app: 'mobile', ios: 'mobile', android: 'mobile',
  admin: 'admin', back_office: 'admin', backoffice: 'admin', console: 'admin', admin_console: 'admin',
  public_api: 'public_api', api: 'public_api', rest: 'public_api', rest_api: 'public_api',
  cli: 'cli', command_line: 'cli', device: 'device', iot: 'device', other: 'other',
};
const BASES: Record<string, SurfaceBasis> = { explicit: 'explicit', inferred: 'inferred' };
const MODES: Record<string, EdgeMode> = { sync: 'SYNC', async: 'ASYNC' };
/** Case, spaces and hyphens are forgiven; any other value is the `fallback` (reported by STEP11-SURFACE-UNKNOWN-VALUE). */
const oneOf = <T extends string>(table: Record<string, T>, value: unknown, fallback: T): T => {
  const key = typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  return Object.hasOwn(table, key) ? table[key]! : fallback;
};
const texts = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value : [])
  .map(text).filter((t): t is string => t !== null);

/** Ids in the known spelling; the unknown ones are returned apart so the caller can report them. */
function split(value: unknown, known: readonly string[]): { kept: string[]; dropped: string[] } {
  const ids = idList(value, known);
  return { kept: ids.filter((id) => known.includes(id)), dropped: ids.filter((id) => !known.includes(id)) };
}

function normalizeInterfaces(rows: unknown[], known: SurfacesKnown, findings: Finding[]): UserInterface[] {
  const interfaces: UserInterface[] = [];
  const names = new Set<string>();
  rows.forEach((raw, i) => {
    const path = `/surfaces/interfaces/${i}`;
    const name = isRecord(raw) ? text(raw.name) : null;
    if (!isRecord(raw) || !name || names.has(name.toLowerCase())) {
      findings.push(finding(RULES.SURFACE_DROPPED, 'warning', path, name ? `Interface "${name}" repeats an earlier one.` : 'An interface without a name is dropped.'));
      return;
    }
    names.add(name.toLowerCase());
    const id = `UI-${interfaces.length + 1}`;
    const actors = split(raw.actors, known.actors);
    const evidence = split(field(raw, 'evidenceIds', 'evidence_ids'), known.evidenceIds);
    const calls: UserInterface['calls'] = [];
    const droppedCalls: string[] = [];
    const oddModes: string[] = [];
    for (const c of Array.isArray(raw.calls) ? raw.calls : []) {
      const target = isRecord(c) ? text(field(c, 'componentId', 'component_id')) : null;
      const componentId = target === null ? null : canonical(target, known.componentIds);
      if (componentId === null || !known.componentIds.includes(componentId)) {
        if (target) droppedCalls.push(target);
        continue;
      }
      if (calls.some((x) => x.componentId === componentId)) continue;
      const mode = oneOf(MODES, isRecord(c) ? c.mode : undefined, 'UNKNOWN');
      if (mode === 'UNKNOWN') oddModes.push(componentId);
      calls.push({ componentId, mode });
    }
    const dropped = [...actors.dropped, ...evidence.dropped, ...droppedCalls];
    if (dropped.length) findings.push(finding(RULES.SURFACE_REFERENCE_DROPPED, 'warning', path, `Interface ${id} cites ids that are not in the input; dropped: ${dropped.join(', ')}.`, id));
    const kind = oneOf<InterfaceKind>(KIND_ALIASES, raw.kind, 'unknown');
    let basis = oneOf<SurfaceBasis>(BASES, raw.basis, 'unknown');
    const odd = (key: string, what: string) => findings.push(finding(
      RULES.SURFACE_UNKNOWN_VALUE, 'warning', `${path}/${key}`, `Interface ${id}: ${what}; the original value is in raw.json.`, id));
    if (kind === 'unknown') odd('kind', 'the kind is outside its list and was set to "unknown"');
    if (basis === 'unknown') odd('basis', 'the basis is neither explicit nor inferred and was set to "unknown"');
    if (oddModes.length) odd('calls', `the mode of the call to ${oddModes.join(', ')} is neither SYNC nor ASYNC and was set to UNKNOWN`);
    // An actor using the interface, or a cited dependency, component or store, does not state it: only a requirement does.
    if (basis === 'explicit' && !evidence.kept.some((e) => known.requirementIds.includes(e))) {
      basis = 'inferred';
      findings.push(finding(RULES.SURFACE_INFERRED, 'info', path, `Interface ${id} "${name}" is marked explicit but cites no requirement; kept as inferred.`, id));
    }
    interfaces.push({
      id, kind, name, basis, actors: actors.kept, purpose: text(raw.purpose) ?? '', manages: texts(raw.manages),
      calls, evidenceIds: evidence.kept, characteristics: [], syncCalls: 0, separable: null,
    });
  });
  return interfaces;
}

function normalizeStores(
  rows: unknown[], known: SurfacesKnown, members: ReadonlyMap<string, readonly string[]>, storeNames: ReadonlyMap<string, string>, findings: Finding[],
): StoreDuty[] {
  const stores: StoreDuty[] = [];
  rows.forEach((raw, i) => {
    const path = `/surfaces/stores/${i}`;
    const given = isRecord(raw) ? text(field(raw, 'storeId', 'store_id')) : null;
    const storeId = given === null ? null : canonical(given, known.storeIds);
    const isKnown = storeId !== null && known.storeIds.includes(storeId);
    if (!isRecord(raw) || !isKnown || stores.some((s) => s.storeId === storeId)) {
      findings.push(finding(RULES.SURFACE_DROPPED, 'warning', path, isKnown
        ? `Store ${storeId} is described twice; the first description is kept.`
        : `Store "${given ?? ''}" is not a store of the input; dropped.`));
      return;
    }
    const member = new Set(members.get(storeId!) ?? []);
    const owner = text(field(raw, 'ownerComponentId', 'owner_component_id'));
    const ownerId = owner === null ? null : canonical(owner, known.componentIds);
    const ownerKept = ownerId !== null && known.componentIds.includes(ownerId) ? ownerId : null;
    // `unknown` is the answer the schema offers for an owner the facts do not show: no owner, and nothing to report.
    const ownerInvented = ownerId !== null && !ownerKept && ownerId.toLowerCase() !== UNKNOWN_OWNER;
    const writers = split(field(raw, 'writerIds', 'writer_ids'), known.componentIds);
    const readers = split(field(raw, 'readerIds', 'reader_ids'), known.componentIds);
    const evidence = split(field(raw, 'evidenceIds', 'evidence_ids'), known.evidenceIds);
    const dropped = [...writers.dropped, ...readers.dropped, ...evidence.dropped, ...(ownerInvented ? [ownerId] : [])];
    if (dropped.length) findings.push(finding(RULES.SURFACE_REFERENCE_DROPPED, 'warning', path, `Store ${storeId} cites ids that are not in the input; dropped: ${dropped.join(', ')}.`, storeId!));
    const issues: string[] = [];
    if (ownerKept && !member.has(ownerKept)) issues.push(`Owner ${ownerKept} does not use this store in the model.`);
    const outside = [...new Set([...writers.kept, ...readers.kept])].filter((id) => !member.has(id));
    if (outside.length) issues.push(`${outside.join(', ')} do not use this store in the model.`);
    if (issues.length) findings.push(finding(RULES.SURFACE_STORE_CHECK, 'warning', path, `Store ${storeId}: ${issues.join(' ')}`, storeId!));
    stores.push({
      storeId: storeId!, name: storeNames.get(storeId!) ?? storeId!, manages: text(raw.manages) ?? '', entities: texts(raw.entities),
      ownerComponentId: ownerKept, writerIds: writers.kept, readerIds: readers.kept, evidenceIds: evidence.kept, issues,
    });
  });
  return stores;
}

/**
 * The surfaces answer, record by record. Interfaces need a name and keep only known components, actors and
 * evidence; a kind, basis or call mode outside its list becomes unknown with a warning; an explicit interface
 * whose evidence cites no requirement id becomes inferred. Stores need a known store id (the first description
 * wins); an owner answered as `unknown` is a null owner; an owner, writer or reader outside the store's members
 * is kept but named in `issues`. The derived fields of an interface are left empty here; step.ts fills them.
 */
export function normalizeSurfaces(
  data: unknown, known: SurfacesKnown, members: ReadonlyMap<string, readonly string[]>, storeNames: ReadonlyMap<string, string>,
): { record: SurfacesRecord; findings: Finding[] } {
  const findings: Finding[] = [];
  const rows = (key: string): unknown[] => (isRecord(data) && Array.isArray(data[key]) ? data[key] as unknown[] : []);
  const interfaces = normalizeInterfaces(rows('interfaces'), known, findings);
  const stores = normalizeStores(rows('stores'), known, members, storeNames, findings);
  const undescribedStores = known.storeIds.filter((id) => !stores.some((s) => s.storeId === id));
  if (undescribedStores.length) {
    findings.push(finding(RULES.SURFACE_STORE_CHECK, 'info', '/surfaces/stores', `The answer describes no use for: ${undescribedStores.join(', ')}.`));
  }
  return { record: { interfaces, stores, undescribedStores }, findings };
}
