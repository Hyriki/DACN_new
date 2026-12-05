import type { Finding } from '../../contracts/finding.js';
import type {
  Basis, CommunicationPath, DeploymentArtifact, DeploymentFact, DeploymentInput, DeploymentModel, DeploymentNode, Deployment, Environment,
  EnvironmentKind, NodeKind, PlacementEdit,
} from './contract.js';
import { finding, RULES } from './rules.js';

// Facts + the 4.7 quanta and connectors → the deployment model, by code (ADR 0007 point 2). Placement is
// conservative (Malek et al., TSE 2012, loc/colloc): every artifact on ONE node of kind `unknown` unless an
// `isolation` fact or a quantum whose L2 style has `distribution: multiple_nodes` asks to separate. The
// reviewer's placement edits are applied last. Nothing is chosen by an LLM.

/** Text that says "local / on premises" (English and Vietnamese). */
const LOCAL = /\b(local(ly)?|on[- ]?prem(ise|ises)?|in[- ]house)\b|cục bộ|tại chỗ|nội bộ/i;
const PROTOCOL = /\b(HTTPS?|SFTP|FTPS?|AMQP|MQTT|gRPC|REST|SOAP|JDBC|SMTP|TCP|UDP|WebSocket)\b/gi;

/** The node kind an isolation statement names; `unknown` when it names none. */
export function kindFromText(text: string): NodeKind {
  if (/virtual machine|\bVMs?\b|máy ảo/i.test(text)) return 'virtual_machine';
  if (/container|docker/i.test(text)) return 'container';
  if (/physical|bare[- ]metal|máy chủ vật lý|máy vật lý/i.test(text)) return 'physical_host';
  return 'unknown';
}

/** The strongest basis of the facts a record rests on (`explicit` wins); `unknown` with no fact. */
export function basisOf(facts: readonly DeploymentFact[]): Basis {
  if (facts.some((f) => f.basis === 'explicit')) return 'explicit';
  if (facts.some((f) => f.basis === 'inferred')) return 'inferred';
  return 'unknown';
}

/** Facts the derivation uses: not rejected and not `none`. */
export const activeFacts = (facts: readonly DeploymentFact[]) => facts.filter((f) => f.review !== 'rejected' && f.kind !== 'none');

const KIND_NAME: Record<NodeKind, string> = {
  virtual_machine: 'Virtual machine', container: 'Container', physical_host: 'Physical host', unknown: 'Isolated node',
  client_device: 'Client device', external_node: 'External node', managed_database_service: 'Managed database',
};
const ENV_NAME: Record<EnvironmentKind, string> = { local: 'Local environment', production: 'Production environment', unspecified: 'Unspecified environment' };

function environmentOf(facts: readonly DeploymentFact[], requirementText: (id: string | null) => string): Environment {
  const placeFacts = facts.filter((f) => f.kind === 'location' || f.kind === 'data_residency');
  const local = placeFacts.filter((f) => LOCAL.test(f.statement) || LOCAL.test(requirementText(f.requirementId)));
  const kind: EnvironmentKind = local.length ? 'local' : facts.some((f) => f.kind === 'location') ? 'production' : 'unspecified';
  const used = kind === 'unspecified' ? [] : placeFacts;
  return { id: 'ENV1', name: ENV_NAME[kind], kind, factIds: used.map((f) => f.id), basis: kind === 'unspecified' ? 'unknown' : basisOf(kind === 'local' ? local : used) };
}

/** Artifacts: one per quantum, one per group of stores used by the same quanta, one per client fact, one per external system. */
function artifactsOf(input: DeploymentInput, facts: readonly DeploymentFact[]): DeploymentArtifact[] {
  const quantumOf = new Map(input.quanta.flatMap((q) => q.componentIds.map((c) => [c, q.id] as const)));
  const factsOn = (target: (f: DeploymentFact) => boolean, kinds: readonly string[]) => facts.filter((f) => kinds.includes(f.kind) && target(f)).map((f) => f.id);
  const sizing = ['scaling', 'availability', 'load'];
  const artifacts: DeploymentArtifact[] = [];
  const add = (a: Omit<DeploymentArtifact, 'id'>) => artifacts.push({ id: `A${artifacts.length + 1}`, ...a });

  for (const q of input.quanta) {
    add({ name: q.name, kind: 'deployable_unit', manifests: [...q.componentIds], dataIds: [], quantumId: q.id,
      factIds: factsOn((f) => f.appliesTo === 'system' || f.appliesTo === q.id, sizing) });
  }
  const groups = new Map<string, { quanta: string[]; stores: DeploymentInput['stores'] }>();
  for (const s of input.stores) {
    const quanta = [...new Set(s.componentIds.map((c) => quantumOf.get(c)).filter((q): q is string => q !== undefined))].sort();
    const key = quanta.join('+');
    const group = groups.get(key) ?? { quanta, stores: [] };
    group.stores.push(s);
    groups.set(key, group);
  }
  for (const { quanta, stores } of groups.values()) {
    const ids = new Set(stores.map((s) => s.id));
    const quantumId = quanta.length === 1 ? quanta[0]! : null;
    // A database product reaches the stores of the system or of their quantum; sizing facts only through a store's own id.
    const product = factsOn((f) => f.appliesTo === 'system' || ids.has(f.appliesTo) || (quantumId !== null && f.appliesTo === quantumId), ['database_product']);
    const names = stores.map((s) => s.name);
    add({ name: names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2} more`, kind: 'data_store', manifests: [], dataIds: [...ids], quantumId,
      factIds: [...product, ...factsOn((f) => ids.has(f.appliesTo), sizing)] });
  }
  for (const f of facts.filter((x) => x.kind === 'client')) {
    add({ name: `Client · ${f.requirementId ?? f.id}`, kind: 'client_app', manifests: [], dataIds: [], quantumId: input.quanta.some((q) => q.id === f.appliesTo) ? f.appliesTo : null, factIds: [f.id] });
  }
  for (const c of input.components.filter((x) => x.kind === 'external_system')) {
    add({ name: c.name, kind: 'external', manifests: [c.id], dataIds: [], quantumId: null, factIds: [] });
  }
  return artifacts;
}

interface Slot { key: string; name: string; kind: NodeKind; origin: DeploymentNode['origin']; facts: DeploymentFact[]; reason: string; basis: Basis }

export interface Derived { model: DeploymentModel; findings: Finding[] }

export function derive(input: DeploymentInput, allFacts: readonly DeploymentFact[], edits: readonly PlacementEdit[] = []): Derived {
  const findings: Finding[] = [];
  const facts = activeFacts(allFacts);
  const requirements = [...input.input.functional_requirements, ...input.input.non_functional_requirements, ...input.input.constraints];
  const requirementText = (id: string | null) => requirements.find((r) => r.id === id)?.text ?? '';
  const environment = environmentOf(facts, requirementText);
  const artifacts = artifactsOf(input, facts);

  // Placement keys: 'default', 'iso:<appliesTo>', 'style:<quantum>', 'client:<fact>', 'ext:<artifact>'.
  const slots = new Map<string, Slot>();
  const placement = new Map<string, string>();
  const isolation = facts.filter((f) => f.kind === 'isolation');
  const isolatedBy = new Map<string, DeploymentFact[]>();
  for (const f of isolation) isolatedBy.set(f.appliesTo, [...(isolatedBy.get(f.appliesTo) ?? []), f]);
  const quantum = new Map(input.quanta.map((q) => [q.id, q]));

  const isoSlot = (target: string): string => {
    const own = isolatedBy.get(target)!;
    const key = `iso:${target}`;
    if (!slots.has(key)) {
      const text = own.map((f) => `${f.statement} ${requirementText(f.requirementId)}`).join(' ');
      const kind = kindFromText(text);
      const what = target === 'system' ? 'the system' : quantum.get(target)?.name ?? target;
      const sources = [...new Set(own.map((f) => f.requirementId ?? f.id))].join(', ');
      slots.set(key, { key, name: `${KIND_NAME[kind]} · ${target === 'system' ? sources : what}`, kind, origin: 'isolation', facts: own, basis: basisOf(own),
        reason: `Isolation ${own.map((f) => f.id).join(', ')} (${own.map((f) => f.requirementId ?? 'no source').join(', ')}) asks to run ${what} apart${kind === 'unknown' ? '; the statement names no node kind' : ''}.` });
    }
    return key;
  };

  for (const a of artifacts) {
    if (a.kind === 'external') {
      slots.set(`ext:${a.id}`, { key: `ext:${a.id}`, name: a.name, kind: 'external_node', origin: 'external', facts: [], basis: 'explicit', reason: 'An external system of the component model runs outside the environment.' });
      placement.set(a.id, `ext:${a.id}`);
      continue;
    }
    if (a.kind === 'client_app') {
      const f = facts.find((x) => x.id === a.factIds[0])!;
      slots.set(`client:${f.id}`, { key: `client:${f.id}`, name: `Client device · ${f.requirementId ?? f.id}`, kind: 'client_device', origin: 'client', facts: [f], basis: f.basis, reason: `Client fact ${f.id}: ${f.statement}` });
      placement.set(a.id, `client:${f.id}`);
      continue;
    }
    const ownStore = a.kind === 'data_store' ? a.dataIds.find((d) => isolatedBy.has(d)) : undefined;
    const q = a.quantumId ? quantum.get(a.quantumId) : undefined;
    let key = 'default';
    if (ownStore) key = isoSlot(ownStore);
    else if (q && isolatedBy.has(q.id)) key = isoSlot(q.id);
    else if (isolatedBy.has('system')) key = isoSlot('system');
    else if (q?.distribution === 'multiple_nodes') {
      key = `style:${q.id}`;
      if (!slots.has(key)) slots.set(key, { key, name: `Node · ${q.name}`, kind: 'unknown', origin: 'style', facts: [], basis: 'inferred',
        reason: `The L2 style of ${q.id} (${q.style}) runs on multiple nodes, so it gets nodes of its own; the kind is not stated.` });
    }
    if (key === 'default' && !slots.has(key)) {
      slots.set(key, { key, name: 'Host', kind: 'unknown', origin: 'default', facts: [], basis: 'unknown',
        reason: 'No fact separates these artifacts, so they share one node of unstated kind (conservative co-location).' });
    }
    placement.set(a.id, key);
  }

  // Nodes in a stable order: default, isolation, style, client, external.
  const order: DeploymentNode['origin'][] = ['default', 'isolation', 'style', 'client', 'external'];
  const nodes: DeploymentNode[] = [];
  const nodeOfSlot = new Map<string, string>();
  for (const origin of order) {
    for (const s of slots.values()) {
      if (s.origin !== origin) continue;
      const id = `N${nodes.length + 1}`;
      nodeOfSlot.set(s.key, id);
      nodes.push({ id, name: s.name, kind: s.kind, parentId: null, factIds: s.facts.map((f) => f.id), basis: s.basis, origin: s.origin, reason: s.reason });
    }
  }
  const deployments: Deployment[] = artifacts.map((a) => {
    const slot = slots.get(placement.get(a.id)!)!;
    return { artifactId: a.id, nodeId: nodeOfSlot.get(slot.key)!, basis: slot.basis, reason: slot.reason, factIds: slot.facts.map((f) => f.id) };
  });

  applyEdits(edits, nodes, deployments, findings);
  const kept = nodes.filter((n) => n.origin === 'reviewer' || n.origin === 'isolation' || n.origin === 'client' || deployments.some((d) => d.nodeId === n.id) || nodes.some((m) => m.parentId === n.id));

  // Runtime and operating system facts on the nodes hosting the deployable units they apply to.
  for (const f of facts.filter((x) => x.kind === 'runtime' || x.kind === 'operating_system')) {
    for (const d of deployments) {
      const a = artifacts.find((x) => x.id === d.artifactId)!;
      if (a.kind !== 'deployable_unit' || (f.appliesTo !== 'system' && f.appliesTo !== a.quantumId)) continue;
      const node = kept.find((n) => n.id === d.nodeId);
      if (node && !node.factIds.includes(f.id)) node.factIds.push(f.id);
    }
  }
  const model: DeploymentModel = { environment, nodes: kept, artifacts, deployments, paths: pathsOf(input, facts, artifacts, kept, deployments) };
  return { model, findings };
}

/** A reviewer's comment as the end of a sentence. */
const note = (comment?: string) => (comment ? `: ${comment.trim().replace(/[.\s]+$/, '')}` : '');

function applyEdits(edits: readonly PlacementEdit[], nodes: DeploymentNode[], deployments: Deployment[], findings: Finding[]) {
  const nodeIds = () => new Set(nodes.map((n) => n.id));
  for (const e of edits) {
    const path = `/placements/${e.id}`;
    if ('kind' in e && !('artifactId' in e)) {
      const node = nodes.find((n) => n.id === e.nodeId);
      if (!node) { findings.push(finding(RULES.DANGLING_REF, 'warning', path, `Placement edit ${e.id} sets the kind of node ${e.nodeId}, which does not exist; ignored.`, e.id)); continue; }
      node.kind = e.kind;
      node.basis = 'explicit';
      node.reason = `${node.reason} Kind set to ${e.kind} by the reviewer (${e.id})${note(e.comment)}.`;
      continue;
    }
    const deployment = deployments.find((d) => d.artifactId === e.artifactId);
    if (!deployment) { findings.push(finding(RULES.DANGLING_REF, 'warning', path, `Placement edit ${e.id} moves artifact ${e.artifactId}, which does not exist; ignored.`, e.id)); continue; }
    let target: string;
    if ('newNode' in e) {
      const parentId = e.newNode.parentId ?? null;
      if (parentId !== null && !nodeIds().has(parentId)) { findings.push(finding(RULES.DANGLING_REF, 'warning', path, `Placement edit ${e.id} nests a new node in ${parentId}, which does not exist; ignored.`, e.id)); continue; }
      target = `N${Math.max(0, ...nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1}`;
      nodes.push({ id: target, name: e.newNode.name, kind: e.newNode.kind, parentId, factIds: [], basis: 'explicit', origin: 'reviewer', reason: `Added by the reviewer (${e.id})${note(e.comment)}.` });
    } else {
      if (!nodeIds().has(e.nodeId)) { findings.push(finding(RULES.DANGLING_REF, 'warning', path, `Placement edit ${e.id} moves ${e.artifactId} to node ${e.nodeId}, which does not exist; ignored.`, e.id)); continue; }
      target = e.nodeId;
    }
    deployment.nodeId = target;
    deployment.basis = 'explicit';
    deployment.factIds = [];
    deployment.reason = `Placed by the reviewer (${e.id})${note(e.comment)}.`;
  }
}

/** Communication paths: 4.7 connectors projected through placement (same node: no path), store access, external systems, clients. */
function pathsOf(input: DeploymentInput, facts: readonly DeploymentFact[], artifacts: DeploymentArtifact[], nodes: DeploymentNode[], deployments: Deployment[]): CommunicationPath[] {
  const nodeOf = new Map(deployments.map((d) => [d.artifactId, d.nodeId]));
  const unitOf = new Map(artifacts.filter((a) => a.kind === 'deployable_unit').map((a) => [a.quantumId!, a.id]));
  const nodeOfQuantum = (q: string) => nodeOf.get(unitOf.get(q) ?? '');
  const storeArtifact = new Map(artifacts.filter((a) => a.kind === 'data_store').flatMap((a) => a.dataIds.map((d) => [d, a] as const)));
  const quantumOf = new Map(input.quanta.flatMap((q) => q.componentIds.map((c) => [c, q.id] as const)));
  const external = new Map(artifacts.filter((a) => a.kind === 'external').map((a) => [a.manifests[0]!, a.id]));
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind]));
  const paths: CommunicationPath[] = [];

  const link = (from: string | undefined, to: string | undefined, part: Partial<Pick<CommunicationPath, 'connectorIds' | 'relationshipIds' | 'storeIds' | 'factIds'>>) => {
    if (!from || !to || from === to) return;
    let p = paths.find((x) => (x.fromNodeId === from && x.toNodeId === to) || (x.fromNodeId === to && x.toNodeId === from));
    if (!p) {
      p = { id: `P${paths.length + 1}`, fromNodeId: from, toNodeId: to, connectorIds: [], relationshipIds: [], storeIds: [], factIds: [], protocol: 'unknown',
        crossesBoundary: (kindOf.get(from) === 'external_node') !== (kindOf.get(to) === 'external_node') };
      paths.push(p);
    }
    for (const field of ['connectorIds', 'relationshipIds', 'storeIds', 'factIds'] as const) {
      for (const id of part[field] ?? []) if (!p[field].includes(id)) p[field].push(id);
    }
  };

  for (const c of input.connectors) {
    if (c.kind === 'shared_data' && c.storeIds.length) {
      for (const s of c.storeIds) {
        const store = storeArtifact.get(s);
        link(nodeOfQuantum(c.fromQuantum), store && nodeOf.get(store.id), { connectorIds: [c.id], storeIds: [s] });
        link(nodeOfQuantum(c.toQuantum), store && nodeOf.get(store.id), { connectorIds: [c.id], storeIds: [s] });
      }
    } else {
      link(nodeOfQuantum(c.fromQuantum), nodeOfQuantum(c.toQuantum), { connectorIds: [c.id] });
    }
  }
  for (const s of input.stores) {
    const store = storeArtifact.get(s.id);
    for (const q of new Set(s.componentIds.map((c) => quantumOf.get(c)).filter((x): x is string => !!x))) {
      link(nodeOfQuantum(q), store && nodeOf.get(store.id), { storeIds: [s.id] });
    }
  }
  for (const r of input.relationships) {
    const [ext, internal] = external.has(r.from) ? [r.from, r.to] : external.has(r.to) ? [r.to, r.from] : [];
    if (!ext || !internal || external.has(internal)) continue;
    const q = quantumOf.get(internal);
    const [a, b] = [nodeOf.get(external.get(ext)!), q ? nodeOfQuantum(q) : undefined];
    if (r.from === ext) link(a, b, { relationshipIds: [r.id] }); else link(b, a, { relationshipIds: [r.id] });
  }
  for (const a of artifacts.filter((x) => x.kind === 'client_app')) {
    const targets = a.quantumId ? [nodeOfQuantum(a.quantumId)] : [...new Set(artifacts.filter((x) => x.kind === 'deployable_unit').map((x) => nodeOf.get(x.id)))];
    for (const t of targets) link(nodeOf.get(a.id), t, { factIds: a.factIds });
  }

  // A protocol only when a fact on a quantum at one end names it.
  for (const p of paths) {
    const quanta = new Set(artifacts.filter((a) => a.quantumId && [p.fromNodeId, p.toNodeId].includes(nodeOf.get(a.id) ?? '')).map((a) => a.quantumId!));
    const named = new Set(facts.filter((f) => quanta.has(f.appliesTo)).flatMap((f) => (f.statement.match(PROTOCOL) ?? []).map((m) => m.toUpperCase())));
    if (named.size) p.protocol = [...named].join('|');
  }
  return paths;
}
