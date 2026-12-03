import type { RunHandle } from '../store/run-store.js';
import { quantumStatus } from './quantum-handoff.js';

// Stage 4.5 → 4.6: the quantum profile the style stage reads (steps/12-style/contract.ts StyleInput), built from
// a run and the quantum groups Quantum Studio returned for it (ADR 0005). Code only, no LLM:
// - quanta: the reviewer's confirmed choice in the receipt (`optimizer.quantum_count.selection.groups`), or groups
//   given by hand when no receipt exists yet;
// - characteristics: the architectural needs of step 6 on the model's revision, per quantum through their
//   componentIds; importance from the requirements' priority (must/should/could → H/M/L) when every need has one;
// - edges: every relationship of the model, between the quanta of its two ends, with its mode;
// - stores: every step 2 data item with its policy, on the quanta whose components read or write it.
// What cannot be placed is left out and named in `notes`; nothing is invented.

export class StyleProfileRefused extends Error {}

export interface StyleProfile {
  /** Raw StyleInput; recommendStyles validates it. */
  input: Record<string, unknown>;
  /** Where the quanta came from. */
  groupsFrom: 'quantum_studio' | 'given';
  /** The component ids of Q1..Qk as used, after what was left out. */
  groups: string[][];
  /** Everything left out, one sentence each. */
  notes: string[];
}

const object = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
const list = (value: unknown): Record<string, any>[] => Array.isArray(value) ? value.map(object) : [];
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

const MODE: Record<string, string> = { sync: 'SYNC', async: 'ASYNC' };
const POLICY: Record<string, string> = { keep_shared: 'KEEP_SHARED', splittable: 'SPLITTABLE' };
const IMPORTANCE: Record<string, 'H' | 'M' | 'L'> = { must: 'H', should: 'M', could: 'L' };
const RANK = { H: 3, M: 2, L: 1 } as const;

/** The quantum groups Quantum Studio confirmed for the model's revision. */
async function studioGroups(root: string, run: RunHandle, revision: number): Promise<string[][]> {
  const status = await quantumStatus(root, run);
  if (!status.handoff) throw new StyleProfileRefused('The run has no Quantum Studio handoff (stage 4.5); send it, or give the groups by hand.');
  if (status.handoff.revision !== revision) throw new StyleProfileRefused(`The handoff was sent for revision ${status.handoff.revision}, but the model is at revision ${revision}.`);
  if (status.receiptError) throw new StyleProfileRefused(`The Quantum Studio receipt cannot be used: ${status.receiptError}`);
  const selection = status.receipt?.optimizer?.quantum_count?.selection;
  if (!selection) throw new StyleProfileRefused('Quantum Studio has no confirmed quantum choice for this run yet.');
  if (selection.state !== 'CONFIRMED') throw new StyleProfileRefused(`The quantum choice in Quantum Studio is ${selection.state}, not CONFIRMED.`);
  return selection.groups;
}

/** Components of the model's revision with the step 2 operations they hold: step 3 for revision 0, else step 7's model. */
async function revisionComponents(run: RunHandle, revision: number): Promise<Record<string, any>[]> {
  if (revision === 0) return list(object(await run.json('3-components/output.json')).components);
  return list(object(object(await run.json(`7-restructure/rev-${revision - 1}/output.json`)).model).components);
}

export async function styleProfile(root: string, run: RunHandle, given?: string[][]): Promise<StyleProfile> {
  const model = object(await run.json('model.json'));
  if (typeof model.revision !== 'number') throw new StyleProfileRefused('The run has no component model; finish the pipeline first.');
  const revision = model.revision;
  const groups = given ?? await studioGroups(root, run, revision);
  const [input, workflows, characteristics, components] = await Promise.all([
    run.json('0-input/output.json'), run.json('2-workflows/output.json'),
    run.json(`6-characteristics/rev-${revision}/output.json`).then(async (v) => v ?? run.json('6-characteristics/output.json')),
    revisionComponents(run, revision),
  ]);
  const notes: string[] = [];
  const names = new Map(list(model.components).map((c) => [String(c.id), String(c.name ?? c.id)]));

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
  for (const id of names.keys()) if (!quantumOf.has(id)) notes.push(`${id} ${names.get(id)} is in no quantum; its relationships and data are left out.`);

  // Characteristics: the qualities of step 6's architectural needs.
  const needs = list(object(characteristics).characteristics).filter((c) => c.architectural === true && typeof c.quality === 'string');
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

  // Edges: one per relationship, between the quanta of its two ends (the same quantum gives a self-edge).
  const edges = list(model.relationships).flatMap((r) => {
    const from = quantumOf.get(r.from);
    const to = quantumOf.get(r.to);
    if (!from || !to) return [];
    return [{ from, to, mode: MODE[r.mode] ?? 'UNKNOWN' }];
  });

  // Stores: a data item lives on the quanta whose components hold an operation that reads or writes it.
  const holder = new Map<string, string>();
  for (const c of components) for (const op of strings(c.operationIds)) if (!holder.has(op)) holder.set(op, String(c.id));
  const stores = list(object(workflows).data).flatMap((d) => {
    const ops = [...strings(d.readBy), ...strings(d.writtenBy)];
    const on = [...new Set(ops.map((op) => quantumOf.get(holder.get(op) ?? '')).filter((q): q is string => q !== undefined))].sort();
    if (on.length === 0) {
      notes.push(`Data ${d.id} ${d.name ?? ''} is used by no operation of a quantum; left out.`.replace('  ', ' '));
      return [];
    }
    return [{ id: String(d.id), policy: POLICY[d.policy] ?? 'UNKNOWN', quanta: on }];
  });

  const title = object(input).title;
  return {
    input: {
      system: { id: `${run.caseName}-${run.runId}`.replace(/[^\w.-]/g, '-'), name: typeof title === 'string' ? title : run.caseName },
      characteristics: scope(needs),
      quanta, edges, stores, mustLinks: [], gaps: [],
    },
    groupsFrom: given ? 'given' : 'quantum_studio',
    groups: members,
    notes,
  };
}
