import type { RunHandle } from '../store/run-store.js';
import { type ConfirmedQuantum, confirmedQuantum, QuantumRefused } from './quantum-run.js';
import { list, object, operationHolders, revisionCharacteristics, revisionComponents, strings } from './revision-artefacts.js';

// Stage 4.5 → 4.6: the quantum profile the style stage reads (steps/12-style/contract.ts StyleInput), built from
// a run and its quantum groups (ADR 0005, ADR 0006). Code only, no LLM:
// - quanta: the selection the reviewer confirmed in stage 4.5 (11-quantum/rev-<n>/selection.json), only while its
//   recheck is CURRENT; or groups given by hand;
// - characteristics: the architectural needs of step 6 on the model's revision, per quantum through their
//   componentIds; importance from the requirements' priority (must/should/could → H/M/L) when every need has one;
// - edges: with a 4.5 selection, the edges of the selection round's reviewed problem with the reviewed mode; by
//   hand, every relationship of the model with its mode; each between the quanta of its two ends;
// - stores: with a 4.5 selection, the reviewed stores (KEEP_SHARED when the reviewer confirmed it, else SPLITTABLE
//   for `splittable` data and UNKNOWN otherwise); by hand, every step 2 data item with its policy; each on the
//   quanta whose components read or write it.
// What cannot be placed is left out and named in `notes`; nothing is invented.

export class StyleProfileRefused extends Error {}

export interface StyleProfile {
  /** Raw StyleInput; recommendStyles validates it. */
  input: Record<string, unknown>;
  /** Where the quanta came from: the confirmed stage 4.5 selection, or groups given by hand. */
  groupsFrom: 'stage_4_5' | 'given';
  /** The component ids of Q1..Qk as used, after what was left out. */
  groups: string[][];
  /** Everything left out, one sentence each. */
  notes: string[];
}

const MODE: Record<string, string> = { sync: 'SYNC', async: 'ASYNC' };
const POLICY: Record<string, string> = { keep_shared: 'KEEP_SHARED', splittable: 'SPLITTABLE' };
const IMPORTANCE: Record<string, 'H' | 'M' | 'L'> = { must: 'H', should: 'M', could: 'L' };
const RANK = { H: 3, M: 2, L: 1 } as const;

/** The confirmed stage 4.5 selection of the revision, or a refusal that says why there is none. */
async function confirmed(run: RunHandle, revision: number): Promise<ConfirmedQuantum> {
  try {
    return await confirmedQuantum(run, revision);
  } catch (error) {
    if (error instanceof QuantumRefused) throw new StyleProfileRefused(error.message);
    throw error;
  }
}

type Edge = { from: string; to: string; mode: string };
type Store = { id: string; policy: string; quanta: string[] };

/** Edges and stores of the selection round's reviewed problem. */
function fromStage45(reviewed: ConfirmedQuantum, quantumOf: Map<string, string>, notes: string[]): { edges: Edge[]; stores: Store[] } {
  const edges = reviewed.problem.edges.flatMap((e) => {
    const from = quantumOf.get(e.source);
    const to = quantumOf.get(e.target);
    return from && to ? [{ from, to, mode: e.mode }] : [];
  });
  const dataPolicy = new Map(reviewed.state.stores.map((s) => [s.id, s.dacnPolicy]));
  const stores = reviewed.problem.stores.flatMap((s) => {
    const on = [...new Set(s.members.map((c) => quantumOf.get(c)).filter((q): q is string => q !== undefined))].sort();
    if (!on.length) {
      notes.push(`Store ${s.id} ${s.name} is on no quantum; left out.`);
      return [];
    }
    const policy = s.policy === 'KEEP_SHARED' ? 'KEEP_SHARED' : dataPolicy.get(s.id) === 'splittable' ? 'SPLITTABLE' : 'UNKNOWN';
    return [{ id: s.id, policy, quanta: on }];
  });
  return { edges, stores };
}

/** Edges and stores of the model and step 2, for groups given by hand. */
async function fromModel(run: RunHandle, revision: number, model: Record<string, any>, quantumOf: Map<string, string>, notes: string[]) {
  const edges = list(model.relationships).flatMap((r) => {
    const from = quantumOf.get(r.from);
    const to = quantumOf.get(r.to);
    return from && to ? [{ from, to, mode: MODE[r.mode] ?? 'UNKNOWN' }] : [];
  });
  const [workflows, components] = await Promise.all([run.json('2-workflows/output.json'), revisionComponents(run, revision)]);
  const holder = operationHolders(components);
  const stores = list(object(workflows).data).flatMap((d) => {
    const ops = [...strings(d.readBy), ...strings(d.writtenBy)];
    const on = [...new Set(ops.map((op) => quantumOf.get(holder.get(op) ?? '')).filter((q): q is string => q !== undefined))].sort();
    if (on.length === 0) {
      notes.push(`Data ${d.id} ${d.name ?? ''} is used by no operation of a quantum; left out.`.replace('  ', ' '));
      return [];
    }
    return [{ id: String(d.id), policy: POLICY[d.policy] ?? 'UNKNOWN', quanta: on }];
  });
  return { edges, stores };
}

export async function styleProfile(run: RunHandle, given?: string[][]): Promise<StyleProfile> {
  const model = object(await run.json('model.json'));
  if (typeof model.revision !== 'number') throw new StyleProfileRefused('The run has no component model; finish the pipeline first.');
  const revision = model.revision;
  const reviewed = given ? null : await confirmed(run, revision);
  const groups = given ?? reviewed!.selection.groups;
  const [input, characteristics] = await Promise.all([run.json('0-input/output.json'), revisionCharacteristics(run, revision)]);
  const notes: string[] = [];
  const names = new Map(list(model.components).map((c) => [String(c.id), String(c.name ?? c.id)]));
  const external = new Set(list(model.components).filter((c) => c.kind === 'external_system').map((c) => String(c.id)));

  // Quanta: Q1..Qk in the order of the groups; a component belongs to the first group that names it.
  const quantumOf = new Map<string, string>();
  const members: string[][] = [];
  groups.forEach((group, i) => {
    const id = `Q${i + 1}`;
    const kept: string[] = [];
    for (const c of group) {
      if (!names.has(c)) notes.push(`${id}: ${c} is not a component of revision ${revision}; left out.`);
      else if (quantumOf.has(c)) notes.push(`${id}: ${c} is already in ${quantumOf.get(c)}; left out here.`);
      else { quantumOf.set(c, id); kept.push(c); }
    }
    members.push(kept);
  });
  for (const id of names.keys()) {
    // Stage 4.5 groups only the system's own components; an external system is never in a quantum there.
    if (!quantumOf.has(id) && !(reviewed && external.has(id))) notes.push(`${id} ${names.get(id)} is in no quantum; its relationships and data are left out.`);
  }

  // Characteristics: the qualities of step 6's architectural needs.
  const needs = list(characteristics.characteristics).filter((c) => c.architectural === true && typeof c.quality === 'string');
  const scope = (picked: Record<string, any>[]) => {
    const byQuality = new Map<string, ('H' | 'M' | 'L' | undefined)[]>();
    for (const n of picked) byQuality.set(n.quality, [...(byQuality.get(n.quality) ?? []), IMPORTANCE[n.priority]]);
    const rated = [...byQuality.values()].every((ps) => ps.some((p) => p !== undefined));
    return [...byQuality.entries()].map(([name, ps]) => {
      if (!rated) return { name };
      const top = ps.filter((p): p is 'H' | 'M' | 'L' => p !== undefined).sort((a, b) => RANK[b] - RANK[a])[0];
      return { name, importance: top };
    });
  };
  if (needs.length === 0) notes.push(`Step 6 has no architectural need on revision ${revision}, so the system has no characteristic.`);

  const quanta = members.map((m, i) => ({
    id: `Q${i + 1}`,
    label: m.map((c) => names.get(c)).join(' + '),
    characteristics: scope(needs.filter((n) => strings(n.componentIds).some((c) => m.includes(c)))),
  }));

  const { edges, stores } = reviewed ? fromStage45(reviewed, quantumOf, notes) : await fromModel(run, revision, model, quantumOf, notes);

  const title = object(input).title;
  return {
    input: {
      system: { id: `${run.caseName}-${run.runId}`.replace(/[^\w.-]/g, '-'), name: typeof title === 'string' ? title : run.caseName },
      characteristics: scope(needs),
      quanta, edges, stores, mustLinks: [], gaps: [],
    },
    groupsFrom: given ? 'given' : 'stage_4_5',
    groups: members,
    notes,
  };
}
