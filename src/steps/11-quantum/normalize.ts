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
