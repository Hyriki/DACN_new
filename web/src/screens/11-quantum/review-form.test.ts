import { describe, expect, it } from 'vitest';
import type { QuantumProposal } from '../../api/types';
import { changedEdges, draftFrom, rationaleAfter, reviewIssues, toRoundRequest } from './review-form';

describe('rationaleAfter', () => {
  it('drops an actor the rationale repeats, and keeps any other rationale', () => {
    expect(rationaleAfter('evaluation script', 'evaluation script: scripted decision')).toBe('scripted decision');
    expect(rationaleAfter('Lan', 'Two quanta: booking scales apart')).toBe('Two quanta: booking scales apart');
    expect(rationaleAfter('', ': x')).toBe(': x');
  });
});

const proposal: QuantumProposal = {
  revision: 0,
  components: [{ id: 'C1', name: 'Booking' }, { id: 'C2', name: 'Access' }, { id: 'C3', name: 'Lookup' }],
  externalSystems: [],
  edges: [
    { id: 'REL1', source: 'C3', target: 'C2', capability: '', dacnMode: 'sync', sourceRequirementIds: ['R4'], basis: 'inferred', rationale: null, mode: 'SYNC' },
    { id: 'REL3', source: 'C3', target: 'C1', capability: '', dacnMode: 'unknown', sourceRequirementIds: [], basis: 'unknown', rationale: null, mode: 'UNKNOWN' },
  ],
  stores: [
    { id: 'D1', name: 'Slot', members: ['C1'], dacnPolicy: 'keep_shared', policyReason: null, proposedPolicy: 'KEEP_SHARED', keepShared: false },
    { id: 'D3', name: 'History', members: ['C1'], dacnPolicy: 'splittable', policyReason: null, proposedPolicy: 'SPLITTABLE', keepShared: false },
  ],
  labels: [{ characteristicId: 'CH2', quality: 'performance', name: 'p95', iso: 'Performance efficiency', componentIds: ['C1', 'C3'], apply: true }],
  keepApart: [],
  requirements: [],
  notes: [],
};

describe('round review form', () => {
  it('pre-ticks keep_shared stores in round 1 and keeps recorded decisions later', () => {
    expect(draftFrom(proposal, true).keepShared).toEqual({ D1: true });
    expect(draftFrom(proposal, false).keepShared).toEqual({ D1: false });
  });

  it('sends the prefill unchanged as actor, rationale, keep-shared of keep_shared stores and the pairs', () => {
    const draft = { ...draftFrom(proposal, true), actor: ' Ann ', rationale: ' ok ' };
    expect(reviewIssues(draft, proposal)).toEqual([]);
    expect(toRoundRequest(draft, proposal)).toEqual({ actor: 'Ann', rationale: 'ok', keepShared: { D1: true }, keepApart: [] });
  });

  it('sends only the edge modes and labels that differ from the prefill', () => {
    const draft = draftFrom(proposal, true, 'Ann');
    draft.rationale = 'REL3 is a queue';
    draft.modes.REL3 = 'ASYNC';
    draft.labels.CH2 = { iso: 'Reliability', componentIds: ['C3', 'C1'], apply: true };
    draft.keepApart = [{ left: 'C1', right: 'C2', basis: ' separate teams ' }];
    expect(changedEdges(draft, proposal)).toEqual(new Set(['REL3']));
    expect(toRoundRequest(draft, proposal)).toEqual({
      actor: 'Ann', rationale: 'REL3 is a queue', modes: { REL3: 'ASYNC' }, keepShared: { D1: true },
      labels: [{ characteristicId: 'CH2', iso: 'Reliability', componentIds: ['C3', 'C1'], apply: true }],
      keepApart: [{ left: 'C1', right: 'C2', basis: 'separate teams' }],
    });
    draft.labels.CH2 = { iso: 'Performance efficiency', componentIds: ['C3', 'C1'], apply: true };
    expect(toRoundRequest(draft, proposal).labels).toBeUndefined();
  });

  it('names what stops the round: an applied label without ISO, bad or repeated pairs, no actor or rationale', () => {
    const draft = draftFrom(proposal, true);
    draft.labels.CH2 = { iso: null, componentIds: ['C1'], apply: true };
    draft.keepApart = [{ left: 'C1', right: 'C1', basis: '' }, { left: 'C2', right: 'C3', basis: '' }, { left: 'C3', right: 'C2', basis: '' }];
    expect(reviewIssues(draft, proposal)).toEqual([
      'CH2 is applied without an ISO 25010 characteristic: pick one or defer it.',
      'A keep-apart pair needs two different components.',
      'The keep-apart pair C3 / C2 is given twice.',
      'Say who records the round.',
      'Say why (rationale).',
    ]);
  });
});
