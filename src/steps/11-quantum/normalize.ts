import type { Finding } from '../../contracts/finding.js';
import { QuantumProblem, type QuantumProblemInput } from './contract.js';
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
 * One partition candidate: assignments `[{componentId, quantum}]` → groups. Component ids get their known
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
      const component = isRecord(a) ? field(a, 'componentId', 'component_id', 'component') : undefined;
      const quantum = isRecord(a) ? field(a, 'quantum', 'quantumId', 'quantum_id') : undefined;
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
export function normalizeCountAnswer(data: unknown, known: { evidenceIds: readonly string[] }): { proposals: unknown[] } {
  const rows = isRecord(data) && Array.isArray(data.proposals) ? data.proposals : [];
  return {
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
