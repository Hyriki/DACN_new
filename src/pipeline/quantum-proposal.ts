import { z } from 'zod';
import { SystemInput } from '../contracts/input.js';
import {
  EdgeMode, ISO25010, type KeepApart, type QuantumComponent, type QuantumProblemInput, type StorePolicy,
} from '../steps/11-quantum/contract.js';
import type { QuantumRequirement } from '../steps/11-quantum/step.js';
import type { RunHandle } from '../store/run-store.js';
import {
  list, object, operationHolders, revisionCharacteristics, revisionComponents, revisionMapping, strings,
} from './revision-artefacts.js';

// Stage 4.5 (ADR 0006 points 2–3): the proposal a round starts from, built by code from the accepted
// revision, and the reviewer's round review applied to it. The result of a review is again a proposal
// (the next round's prefill) and the QuantumProblem the solver sees. Nothing is invented: what cannot be
// placed is left out and named in `notes`.

/** The request cannot be carried out in the run's present state (HTTP 409). */
export class QuantumRefused extends Error {}
/** The request names things that do not exist or is incomplete (HTTP 400). */
export class QuantumBadRequest extends Error {}

/** Step 6 quality → ISO/IEC 25010:2023 characteristic; `other` and `unknown` have no default (the reviewer picks). */
export const ISO_OF_QUALITY: Record<string, ISO25010 | null> = {
  performance: 'Performance efficiency',
  scalability: 'Flexibility',
  availability: 'Reliability',
  reliability: 'Reliability',
  security: 'Security',
  privacy: 'Security',
  data_integrity: 'Security',
  auditability: 'Security',
  modifiability: 'Maintainability',
  interoperability: 'Compatibility',
  deployment: 'Flexibility',
  other: null,
  unknown: null,
};

const MODE: Record<string, EdgeMode> = { sync: 'SYNC', async: 'ASYNC', unknown: 'UNKNOWN' };

export interface ProposalEdge {
  /** The relationship id. */
  id: string;
  source: string;
  target: string;
  capability: string;
  /** The relationship's mode in the model. */
  dacnMode: string;
  sourceRequirementIds: string[];
  basis: string;
  rationale: string | null;
  /** Mode the solver uses: DACN's, `UNKNOWN` when the relationship has no source requirement; the reviewer may change it. */
  mode: EdgeMode;
}

export interface ProposalStore {
  /** The step 2 data id. */
  id: string;
  name: string;
  /** Internal components holding an operation that reads or writes it. */
  members: string[];
  /** Step 2 policy: keep_shared, splittable or unknown. */
  dacnPolicy: string;
  policyReason: string | null;
  /** KEEP_SHARED for a keep_shared data item, else SPLITTABLE. */
  proposedPolicy: StorePolicy;
  /** Confirmed by the reviewer as a hard KEEP_SHARED rule. False until a review confirms it. */
  keepShared: boolean;
}

export interface ProposalLabel {
  /** The step 6 characteristic id. */
  characteristicId: string;
  quality: string;
  name: string;
  /** ISO/IEC 25010 characteristic; null when the table has none and the reviewer has not picked one. */
  iso: ISO25010 | null;
  /** Internal components the label is put on. */
  componentIds: string[];
  /** Applied in this round; deferred otherwise. */
  apply: boolean;
}

/** The prefill of a round: round 1 from DACN, round r > 1 from round r − 1's review. */
export interface QuantumProposal {
  revision: number;
  /** Internal components (the model's components except external systems). */
  components: QuantumComponent[];
  externalSystems: QuantumComponent[];
  edges: ProposalEdge[];
  stores: ProposalStore[];
  labels: ProposalLabel[];
  keepApart: KeepApart[];
  /** For display and for the LLM calls; step 2's mapping is shown, not optimised. */
  requirements: QuantumRequirement[];
  /** What was left out, one sentence each. */
  notes: string[];
}

/** The proposal of the revision's first round, from the run's artefacts. Throws QuantumRefused when a needed artefact is missing. */
export async function buildProposal(run: RunHandle, revision: number): Promise<QuantumProposal> {
  const model = object(await run.json('model.json'));
  if (model.revision !== revision) throw new QuantumRefused(`Revision ${revision} is not the current component model.`);
  const parsed = SystemInput.safeParse(await run.json('0-input/output.json'));
  if (!parsed.success) throw new QuantumRefused('The run has no valid source requirements.');
  const [workflows, components, mapping, characteristics] = await Promise.all([
    run.json('2-workflows/output.json'), revisionComponents(run, revision), revisionMapping(run, revision), revisionCharacteristics(run, revision),
  ]);
  if (!workflows) throw new QuantumRefused('The run has no step 2 output; finish the DACN pipeline first.');
  const notes: string[] = [];

  const all = list(model.components).map((c) => ({ id: String(c.id), name: String(c.name ?? c.id), external: c.kind === 'external_system' }));
  const internal = all.filter((c) => !c.external).map(({ id, name }) => ({ id, name }));
  const externalSystems = all.filter((c) => c.external).map(({ id, name }) => ({ id, name }));
  if (!internal.length) throw new QuantumRefused(`Revision ${revision} has no internal component to group into quanta.`);
  const isInternal = new Set(internal.map((c) => c.id));

  const edges: ProposalEdge[] = list(model.relationships).flatMap((r) => {
    const id = String(r.id);
    if (!isInternal.has(r.from) || !isInternal.has(r.to)) {
      notes.push(`${id} ${r.from}→${r.to} involves an external system or an unknown component; it is not an edge.`);
      return [];
    }
    if (r.from === r.to) {
      notes.push(`${id} links ${r.from} to itself; it is not an edge.`);
      return [];
    }
    const sources = strings(r.sourceRequirementIds);
    const dacnMode = typeof r.mode === 'string' ? r.mode : 'unknown';
    return [{
      id, source: r.from, target: r.to, capability: String(r.capability ?? ''), dacnMode, sourceRequirementIds: sources,
      basis: String(r.basis ?? 'unknown'), rationale: typeof r.rationale === 'string' ? r.rationale : null,
      mode: sources.length ? MODE[dacnMode] ?? 'UNKNOWN' : 'UNKNOWN',
    }];
  });

  const holder = operationHolders(components);
  const stores: ProposalStore[] = list(object(workflows).data).flatMap((d) => {
    const ops = [...strings(d.readBy), ...strings(d.writtenBy)];
    const members = [...new Set(ops.map((op) => holder.get(op)).filter((c): c is string => c !== undefined && isInternal.has(c)))].sort();
    if (!members.length) {
      notes.push(`Data ${d.id} is used by no operation of an internal component; it is not a store.`);
      return [];
    }
    const dacnPolicy = typeof d.policy === 'string' ? d.policy : 'unknown';
    return [{
      id: String(d.id), name: String(d.name ?? d.id), members, dacnPolicy,
      policyReason: typeof d.policyReason === 'string' ? d.policyReason : null,
      proposedPolicy: dacnPolicy === 'keep_shared' ? 'KEEP_SHARED' as const : 'SPLITTABLE' as const, keepShared: false,
    }];
  });

  const labels: ProposalLabel[] = list(characteristics.characteristics).filter((c) => c.architectural === true).map((c) => {
    const iso = ISO_OF_QUALITY[c.quality] ?? null;
    const componentIds = strings(c.componentIds).filter((id) => isInternal.has(id));
    if (!componentIds.length) notes.push(`Characteristic ${c.id} is on no internal component; its label applies nowhere until the reviewer places it.`);
    return { characteristicId: String(c.id), quality: String(c.quality), name: String(c.name ?? c.id), iso, componentIds, apply: iso !== null && componentIds.length > 0 };
  });

  const byRequirement = new Map<string, Set<string>>();
  for (const m of list(mapping.mappings)) {
    const id = object(m.target).requirementId;
    if (typeof id !== 'string') continue;
    const set = byRequirement.get(id) ?? new Set<string>();
    for (const c of strings(m.componentIds)) if (isInternal.has(c)) set.add(c);
    byRequirement.set(id, set);
  }
  const input = parsed.data;
  const requirement = (kind: QuantumRequirement['kind']) => (r: { id: string; text: string }): QuantumRequirement =>
    ({ id: r.id, kind, text: r.text, componentIds: [...(byRequirement.get(r.id) ?? [])].sort() });
  const requirements = [
    ...input.functional_requirements.map(requirement('FR')),
    ...input.non_functional_requirements.map(requirement('NFR')),
    ...input.constraints.map(requirement('CONSTRAINT')),
  ];

  return { revision, components: internal, externalSystems, edges, stores, labels, keepApart: [], requirements, notes };
}

// ------------------------------------------------------------------ the round review

const Id = z.string().min(1).max(120);
const bounded = <T extends z.ZodType>(value: T, max: number) =>
  z.record(Id, value).refine((r) => Object.keys(r).length <= max, `at most ${max} entries`);

/** One round's review (steps 2–5 of the DACN flow). Every field but actor and rationale defaults to the prefill. */
export const RoundReview = z.strictObject({
  /** Edge (relationship) id → mode. */
  modes: bounded(EdgeMode, 2000).optional(),
  labels: z.array(z.strictObject({
    characteristicId: Id,
    iso: ISO25010.nullable(),
    componentIds: z.array(Id).max(500),
    apply: z.boolean(),
  })).max(1000).optional(),
  /** Store (data) id → confirmed as a hard KEEP_SHARED rule. Only a keep_shared data item can be confirmed. */
  keepShared: bounded(z.boolean(), 2000).optional(),
  /** Replaces the prefill's list when given. */
  keepApart: z.array(z.strictObject({ left: Id, right: Id, basis: z.string().max(1000).default('') })).max(500).optional(),
  actor: z.string().trim().min(1).max(100),
  rationale: z.string().trim().min(1).max(1500),
});
export type RoundReview = z.infer<typeof RoundReview>;

/** The prefill with the review applied. Throws QuantumBadRequest naming every id that does not exist or every rule broken. */
export function applyReview(prefill: QuantumProposal, review: RoundReview): QuantumProposal {
  const errors: string[] = [];
  const components = new Set(prefill.components.map((c) => c.id));
  const edgeIds = new Set(prefill.edges.map((e) => e.id));
  for (const id of Object.keys(review.modes ?? {})) if (!edgeIds.has(id)) errors.push(`Edge ${id} does not exist.`);
  const edges = prefill.edges.map((e) => ({ ...e, mode: review.modes?.[e.id] ?? e.mode }));

  const storeIds = new Map(prefill.stores.map((s) => [s.id, s]));
  for (const [id, keep] of Object.entries(review.keepShared ?? {})) {
    const store = storeIds.get(id);
    if (!store) errors.push(`Store ${id} does not exist.`);
    else if (keep && store.proposedPolicy !== 'KEEP_SHARED') errors.push(`Store ${id} is ${store.dacnPolicy} in step 2; only a keep_shared data item can be confirmed as KEEP_SHARED.`);
  }
  const stores = prefill.stores.map((s) => ({ ...s, keepShared: review.keepShared?.[s.id] ?? s.keepShared }));

  const given = new Map<string, NonNullable<RoundReview['labels']>[number]>();
  const known = new Set(prefill.labels.map((l) => l.characteristicId));
  for (const l of review.labels ?? []) {
    if (!known.has(l.characteristicId)) errors.push(`Characteristic ${l.characteristicId} has no label in this round.`);
    else if (given.has(l.characteristicId)) errors.push(`Characteristic ${l.characteristicId} is reviewed twice.`);
    const unknown = l.componentIds.filter((c) => !components.has(c));
    if (unknown.length) errors.push(`Label ${l.characteristicId} names components that are not internal components: ${unknown.join(', ')}.`);
    if (l.apply && l.iso === null) errors.push(`Label ${l.characteristicId} is applied without an ISO/IEC 25010 characteristic.`);
    given.set(l.characteristicId, l);
  }
  const labels = prefill.labels.map((l) => {
    const r = given.get(l.characteristicId);
    return r ? { ...l, iso: r.iso, componentIds: [...new Set(r.componentIds)], apply: r.apply } : l;
  });

  const keepApart = review.keepApart ?? prefill.keepApart;
  const pairs = new Set<string>();
  for (const p of keepApart) {
    if (!components.has(p.left) || !components.has(p.right)) errors.push(`KEEP_APART ${p.left}/${p.right} names a component that is not an internal component.`);
    else if (p.left === p.right) errors.push(`KEEP_APART ${p.left}/${p.right} needs two different components.`);
    const key = JSON.stringify([p.left, p.right].sort());
    if (pairs.has(key)) errors.push(`KEEP_APART ${p.left}/${p.right} is given twice.`);
    pairs.add(key);
  }
  if (errors.length) throw new QuantumBadRequest(errors.join(' '));
  return { ...prefill, edges, stores, labels, keepApart: keepApart.map((p) => ({ left: p.left, right: p.right, basis: p.basis ?? '' })) };
}

const edgeBasis = (e: ProposalEdge): string =>
  `${e.basis}${e.sourceRequirementIds.length ? ` · ${e.sourceRequirementIds.join(', ')}` : ''}${e.rationale ? `: ${e.rationale}` : ''}`;

/** The label a characteristic puts on its components (ADR 0006 point 2). */
export const labelText = (iso: string, characteristicId: string): string => `${iso} · ${characteristicId}`;

/** The QuantumProblem of a reviewed round (before normalizeProblem). */
export function problemOf(state: QuantumProposal): QuantumProblemInput {
  const labels: Record<string, string[]> = {};
  for (const l of state.labels) {
    if (!l.apply || !l.iso) continue;
    for (const c of l.componentIds) (labels[c] ??= []).push(labelText(l.iso, l.characteristicId));
  }
  return {
    components: state.components,
    edges: state.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, mode: e.mode, weight: 1, localTransaction: false, basis: edgeBasis(e) })),
    stores: state.stores.map((s) => ({
      id: s.id, name: s.name, members: s.members, policy: s.keepShared ? 'KEEP_SHARED' : 'SPLITTABLE', weight: 1, basis: s.policyReason ?? '',
    })),
    keepApart: state.keepApart,
    labels,
  };
}
