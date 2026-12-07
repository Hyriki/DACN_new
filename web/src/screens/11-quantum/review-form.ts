import type { EdgeMode, Iso25010, KeepApartPair, QuantumProposal, RoundReviewBody } from '../../api/types';

// The round review form of stage 4.5 (steps 2–5) as plain data: what the reviewer changes on the round's
// prefill, and the body of POST .../quantum/rounds. Only what differs from the prefill is sent for edge
// modes and labels, so the recorded review says what the reviewer changed; keep-shared is sent for every
// store step 2 marked keep_shared (the only ones the server lets the reviewer confirm).

export interface LabelDraft { iso: Iso25010 | null; componentIds: string[]; apply: boolean }

export interface ReviewDraft {
  modes: Record<string, EdgeMode>;
  labels: Record<string, LabelDraft>;
  keepShared: Record<string, boolean>;
  keepApart: KeepApartPair[];
  actor: string;
  rationale: string;
}

/** Stores the reviewer may confirm as a hard KEEP_SHARED rule. */
export const confirmable = (proposal: QuantumProposal) => proposal.stores.filter((s) => s.proposedPolicy === 'KEEP_SHARED');

/**
 * The form on a round's prefill. Round 1 comes from DACN, where no store is confirmed yet: keep_shared stores are
 * ticked from step 2's policy. Later rounds start from the previous round's decisions as they were recorded.
 */
export function draftFrom(proposal: QuantumProposal, preTick: boolean, actor = ''): ReviewDraft {
  return {
    modes: Object.fromEntries(proposal.edges.map((e) => [e.id, e.mode])),
    labels: Object.fromEntries(proposal.labels.map((l) => [l.characteristicId, { iso: l.iso, componentIds: [...l.componentIds], apply: l.apply }])),
    keepShared: Object.fromEntries(confirmable(proposal).map((s) => [s.id, preTick ? true : s.keepShared])),
    keepApart: proposal.keepApart.map((p) => ({ ...p })),
    actor,
    rationale: '',
  };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Edge ids whose mode differs from the prefill. */
export const changedEdges = (draft: ReviewDraft, proposal: QuantumProposal): Set<string> =>
  new Set(proposal.edges.filter((e) => (draft.modes[e.id] ?? e.mode) !== e.mode).map((e) => e.id));

/** Characteristic ids whose label differs from the prefill. */
export function changedLabels(draft: ReviewDraft, proposal: QuantumProposal): Set<string> {
  return new Set(proposal.labels.filter((l) => {
    const d = draft.labels[l.characteristicId];
    return d !== undefined && (d.iso !== l.iso || d.apply !== l.apply || !sameSet(d.componentIds, l.componentIds));
  }).map((l) => l.characteristicId));
}

/** What stops the round from being recorded, one sentence each; empty when it can be sent. */
export function reviewIssues(draft: ReviewDraft, proposal: QuantumProposal): string[] {
  const issues: string[] = [];
  for (const l of proposal.labels) {
    const d = draft.labels[l.characteristicId];
    if (d?.apply && d.iso === null) issues.push(`${l.characteristicId} is applied without an ISO 25010 characteristic: pick one or defer it.`);
  }
  const pairs = new Set<string>();
  for (const p of draft.keepApart) {
    if (!p.left || !p.right || p.left === p.right) issues.push('A keep-apart pair needs two different components.');
    const key = [p.left, p.right].sort().join('|');
    if (pairs.has(key)) issues.push(`The keep-apart pair ${p.left} / ${p.right} is given twice.`);
    pairs.add(key);
  }
  if (!draft.actor.trim()) issues.push('Say who records the round.');
  if (!draft.rationale.trim()) issues.push('Say why (rationale).');
  return [...new Set(issues)];
}

/** A recorded rationale as shown after its actor: a rationale that repeats the actor (`evaluation script: …`) loses the repeat. */
export function rationaleAfter(actor: string, rationale: string): string {
  const prefix = `${actor.trim()}:`;
  return actor.trim() && rationale.toLowerCase().startsWith(prefix.toLowerCase()) ? rationale.slice(prefix.length).trim() : rationale;
}

/** The body of POST .../quantum/rounds. */
export function toRoundRequest(draft: ReviewDraft, proposal: QuantumProposal): RoundReviewBody {
  const edges = changedEdges(draft, proposal);
  const labels = changedLabels(draft, proposal);
  const body: RoundReviewBody = { actor: draft.actor.trim(), rationale: draft.rationale.trim() };
  if (edges.size) body.modes = Object.fromEntries([...edges].map((id) => [id, draft.modes[id]!]));
  if (labels.size) body.labels = [...labels].map((id) => ({ characteristicId: id, ...draft.labels[id]! }));
  const stores = confirmable(proposal);
  if (stores.length) body.keepShared = Object.fromEntries(stores.map((s) => [s.id, draft.keepShared[s.id] ?? false]));
  body.keepApart = draft.keepApart.map((p) => ({ left: p.left, right: p.right, basis: p.basis.trim() }));
  return body;
}
