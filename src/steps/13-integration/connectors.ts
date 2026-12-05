import {
  type Communication, type Connector, type ConnectorKind, type Consistency, type Coordination, type ExternalLink,
  type IntegratedQuantum, type ScenarioCheck, sagaOf, type Style,
} from './contract.js';
import type { IntegrationKnowledge } from './knowledge.js';
import type { Context } from './normalize.js';

// The integrated quanta and the connectors between them, derived conservatively (ADR 0007):
// - communication from the reviewed 4.5 edge's mode (the relationship's own mode when it has no edge);
// - kind: sync → call, async → message, unknown → unknown; a store whose members lie in several quanta gives a
//   shared_data connector between each pair of them;
// - consistency `atomic` only when the connector touches a KEEP_SHARED store, `eventual` only for an async
//   connector whose touched stores are all SPLITTABLE (S75-ASYNC-SPLIT), otherwise `unknown`;
// - coordination `orchestrated` only when, in one step 5 scenario, one quantum starts connectors to two or more
//   quanta; `choreographed` only when a scenario chains connectors (a quantum passes the work on) with no fan-out;
//   `unknown` otherwise, or when scenarios disagree.
// One connector per (from, to, kind); the reverse direction is another connector.

const COMMUNICATION: Record<string, Communication> = { SYNC: 'sync', ASYNC: 'async', UNKNOWN: 'unknown', sync: 'sync', async: 'async', unknown: 'unknown' };
const KIND: Record<Communication, ConnectorKind> = { sync: 'call', async: 'message', unknown: 'unknown' };
const KIND_ORDER: ConnectorKind[] = ['call', 'message', 'shared_data', 'unknown'];

export function buildQuanta(ctx: Context, k: IntegrationKnowledge): IntegratedQuantum[] {
  const { style } = ctx.input;
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  return ctx.groups.map((g) => {
    const approved = style.status === 'approved' ? style.quanta.find((q) => same(q.componentIds, g.componentIds)) : undefined;
    const s: Style | 'unknown' = approved?.style ?? 'unknown';
    return {
      id: g.id, componentIds: g.componentIds,
      name: g.componentIds.map((c) => ctx.names.get(c) ?? c).join(' + '),
      style: s, styleSource: approved ? 'approved_bundle' : 'none',
      distribution: s === 'unknown' ? 'unknown' : k.features.get(s)?.distribution ?? 'unknown',
      labels: [...new Set(g.componentIds.flatMap((c) => ctx.input.labels[c] ?? []))].sort(),
    };
  });
}

interface Draft {
  from: string;
  to: string;
  kind: ConnectorKind;
  communication: Communication;
  relationshipIds: string[];
  edgeIds: string[];
  storeIds: Set<string>;
  sources: Set<string>;
  /** The `to` components of the carried relationships. */
  targets: Set<string>;
  notes: string[];
}

export function buildConnectors(ctx: Context): Connector[] {
  const { input, quantumOf, order } = ctx;
  const edges = new Map(input.edges.map((e) => [e.id, e]));
  const drafts = new Map<string, Draft>();
  const draftOf = (from: string, to: string, kind: ConnectorKind, communication: Communication) => {
    const key = `${from}|${to}|${kind}`;
    let d = drafts.get(key);
    if (!d) drafts.set(key, d = { from, to, kind, communication, relationshipIds: [], edgeIds: [], storeIds: new Set(), sources: new Set(), targets: new Set(), notes: [] });
    return d;
  };

  for (const r of input.relationships) {
    const from = quantumOf.get(r.from);
    const to = quantumOf.get(r.to);
    if (!from || !to || from === to) continue;
    const edge = edges.get(r.id);
    const communication = COMMUNICATION[edge ? edge.mode : r.mode] ?? 'unknown';
    const d = draftOf(from, to, KIND[communication], communication);
    d.relationshipIds.push(r.id);
    if (edge) d.edgeIds.push(edge.id);
    d.targets.add(r.to);
    for (const s of r.sourceRequirementIds) d.sources.add(s);
  }

  const storesOn = input.stores.map((s) => ({ store: s, quanta: [...new Set(s.members.map((c) => quantumOf.get(c)).filter((q): q is string => !!q))].sort((a, b) => order.get(a)! - order.get(b)!) }));
  for (const { store, quanta } of storesOn) {
    for (let i = 0; i < quanta.length; i++) {
      for (let j = i + 1; j < quanta.length; j++) draftOf(quanta[i]!, quanta[j]!, 'shared_data', 'unknown').storeIds.add(store.id);
    }
  }
  // The stores a call, message or unknown connector touches: shared by its two quanta, or KEEP_SHARED and held by a component it reaches.
  for (const d of drafts.values()) {
    if (d.kind === 'shared_data') continue;
    for (const { store, quanta } of storesOn) {
      const shared = quanta.includes(d.from) && quanta.includes(d.to);
      const reached = store.policy === 'KEEP_SHARED' && store.members.some((c) => d.targets.has(c));
      if (shared || reached) d.storeIds.add(store.id);
    }
  }

  const policy = new Map(input.stores.map((s) => [s.id, s.policy]));
  const sorted = [...drafts.values()].sort((a, b) =>
    order.get(a.from)! - order.get(b.from)! || order.get(a.to)! - order.get(b.to)! || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const connectors = sorted.map((d, i): Connector => {
    const storeIds = [...d.storeIds].sort();
    const policies = storeIds.map((s) => policy.get(s));
    const consistency: Consistency = policies.includes('KEEP_SHARED') ? 'atomic'
      : d.communication === 'async' && policies.length > 0 && policies.every((p) => p === 'SPLITTABLE') ? 'eventual' : 'unknown';
    const basis = [
      d.kind === 'shared_data'
        ? `Stores ${storeIds.join(', ')} have members in ${d.from} and ${d.to}; a shared store is not a call, so communication is unknown.`
        : `${d.relationshipIds.join(', ')} ${d.relationshipIds.length === 1 ? 'is' : 'are'} ${d.communication.toUpperCase()} ${d.edgeIds.length === d.relationshipIds.length ? 'in the reviewed 4.5 problem' : 'by the model (no reviewed 4.5 edge for all of them)'}, so the connector is a ${d.kind}.`,
      consistency === 'atomic' ? `It touches the KEEP_SHARED store ${storeIds.filter((s) => policy.get(s) === 'KEEP_SHARED').join(', ')}, so consistency is atomic.`
        : consistency === 'eventual' ? `It is async and touches only SPLITTABLE stores (${storeIds.join(', ')}), so consistency is eventual.`
        : 'No KEEP_SHARED store is touched, so consistency stays unknown.',
    ];
    return {
      id: `X${i + 1}`, fromQuantum: d.from, toQuantum: d.to, communication: d.communication, consistency, coordination: 'unknown', kind: d.kind,
      relationshipIds: d.relationshipIds, edgeIds: d.edgeIds, storeIds, sourceRequirementIds: [...d.sources].sort(), basis: basis.join(' '), saga: null,
    };
  });
  return withCoordination(connectors, input.scenarios);
}

/** Coordination from the step 5 scenarios that use the connectors, then the saga cell. */
function withCoordination(connectors: Connector[], scenarios: Context['input']['scenarios']): Connector[] {
  const seen = new Map<string, Map<Coordination, string[]>>();
  const mark = (c: Connector, how: Coordination, scenario: string) => {
    const byHow = seen.get(c.id) ?? new Map<Coordination, string[]>();
    byHow.set(how, [...(byHow.get(how) ?? []), scenario]);
    seen.set(c.id, byHow);
  };
  for (const s of scenarios) {
    const used = connectors.filter((c) => c.kind !== 'shared_data' && c.relationshipIds.some((r) => s.relationshipIds.includes(r)));
    const targets = new Map<string, Set<string>>();
    for (const c of used) targets.set(c.fromQuantum, (targets.get(c.fromQuantum) ?? new Set()).add(c.toQuantum));
    const hubs = new Set([...targets].filter(([, to]) => to.size >= 2).map(([from]) => from));
    for (const c of used) {
      if (hubs.has(c.fromQuantum)) mark(c, 'orchestrated', s.id);
      else if (!hubs.size && used.some((o) => o !== c && (o.toQuantum === c.fromQuantum || o.fromQuantum === c.toQuantum))) mark(c, 'choreographed', s.id);
    }
  }
  return connectors.map((c) => {
    const byHow = seen.get(c.id);
    let coordination: Coordination = 'unknown';
    let sentence = 'No scenario fans out from one quantum or chains connectors through it, so coordination stays unknown.';
    if (byHow?.size === 1) {
      const [how, ids] = [...byHow][0]!;
      coordination = how;
      sentence = how === 'orchestrated'
        ? `In ${ids.join(', ')} ${c.fromQuantum} starts connectors to two or more quanta, so coordination is orchestrated.`
        : `In ${ids.join(', ')} the work is passed on from quantum to quantum with no fan-out, so coordination is choreographed.`;
    } else if (byHow && byHow.size > 1) {
      sentence = `Scenarios disagree (orchestrated in ${byHow.get('orchestrated')!.join(', ')}, choreographed in ${byHow.get('choreographed')!.join(', ')}), so coordination stays unknown.`;
    }
    const next = { ...c, coordination, basis: `${c.basis} ${sentence}` };
    return { ...next, saga: sagaOf(next) };
  });
}

/** Each external system with the quanta that use it or that it uses. */
export function externalLinks(ctx: Context): ExternalLink[] {
  return [...ctx.external].map((id) => {
    const rels = ctx.input.relationships.filter((r) => r.from === id || r.to === id);
    const quanta = [...new Set(rels.map((r) => ctx.quantumOf.get(r.from === id ? r.to : r.from)).filter((q): q is string => !!q))]
      .sort((a, b) => ctx.order.get(a)! - ctx.order.get(b)!);
    return { componentId: id, name: ctx.names.get(id) ?? id, quantumIds: quanta, relationshipIds: rels.map((r) => r.id) };
  });
}

/** Each step 5 scenario projected on the quanta: the path, the crossings and the connectors that carry them. */
export function scenarioChecks(ctx: Context, connectors: readonly Connector[]): ScenarioCheck[] {
  const rels = new Map(ctx.input.relationships.map((r) => [r.id, r]));
  const interacting = connectors.filter((c) => c.kind !== 'shared_data');
  return ctx.input.scenarios.map((s) => {
    const path: string[] = [];
    for (const c of s.componentIds) {
      const q = ctx.quantumOf.get(c);
      if (q && path.at(-1) !== q) path.push(q);
    }
    const pairs = new Map<string, [string, string]>();
    for (let i = 1; i < path.length; i++) pairs.set(`${path[i - 1]}→${path[i]}`, [path[i - 1]!, path[i]!]);
    for (const id of s.relationshipIds) {
      const r = rels.get(id);
      const from = r && ctx.quantumOf.get(r.from);
      const to = r && ctx.quantumOf.get(r.to);
      if (from && to && from !== to && !pairs.has(`${to}→${from}`)) pairs.set(`${from}→${to}`, [from, to]);
    }
    const carriedBy = new Set<string>();
    let missing = 0;
    for (const [a, b] of pairs.values()) {
      // The connectors carrying the scenario's own relationships first, else those in the path's direction, else the reverse.
      const between = (x: string, y: string) => interacting.filter((c) => c.fromQuantum === x && c.toQuantum === y);
      const own = [...between(a, b), ...between(b, a)].filter((c) => c.relationshipIds.some((r) => s.relationshipIds.includes(r)));
      const found = own.length ? own : between(a, b).length ? between(a, b) : between(b, a);
      if (!found.length) missing++;
      for (const c of found) carriedBy.add(c.id);
    }
    const connectorIds = interacting.filter((c) => carriedBy.has(c.id)).map((c) => c.id);
    const status: ScenarioCheck['status'] = path.length === 0 ? 'unknown' : pairs.size === 0 ? 'local' : missing ? 'missing_connector' : 'carried';
    return {
      scenarioId: s.id, quantaPath: path, crossings: [...pairs.keys()], connectorIds,
      syncCrossings: interacting.filter((c) => carriedBy.has(c.id) && c.communication === 'sync').length, status,
    };
  });
}
