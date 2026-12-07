import { describe, expect, it } from 'vitest';
import type { QuantumStatus, RoundView, RunDetail } from '../api/types';
import { buildTrack } from './track';
import { built, detail } from './track.fixtures';
import { resolveView } from './views';

// The stages that are not released: 4.4 to 4.8 as previews, folded or spread into their steps (4.7, 4.8 with their status: later-stages.test.ts).

/** GET .../quantum of revision 1, accepted, with `rounds` (recorded or not) and an optional selection state. */
const quantumStatus = (rounds: { recorded: boolean; feedback?: string }[], selection: 'CURRENT' | 'STALE' | null = null): QuantumStatus => ({
  revision: 1, accepted: true, reason: null, maxRounds: 5, currentRound: rounds.length, proposal: null, characteristicRanking: [],
  rounds: rounds.map((r, i) => ({ round: i + 1, startedAt: null, feedback: r.feedback ?? null, review: r.recorded ? {} : null }) as RoundView),
  selection: selection ? { round: 1, groups: [['C1']] } as QuantumStatus['selection'] : null,
  recheck: selection === 'STALE' ? { status: 'STALE', guard: {} as never } : selection ? { status: 'CURRENT', guard: null } : null,
});

describe('buildTrack, unreleased stages', () => {
  it('unlocks stage 4.5 only after acceptance of the exact current revision', () => {
    const reviewed = detail({
      ...built,
      reviews: [{ id: 'REV-1', revision: 1, decision: 'accept', comment: 'Reviewed', reviewedAt: '2026-12-01T00:00:00Z', stopped: 'no_issues', openIssueIds: [] }],
    });
    const t = buildTrack(reviewed, 'stage-4.5', 5);
    expect(t.stations.find((s) => s.id === 'stage-4.4')).toMatchObject({ status: 'available', sub: 'accepted · no LLM review', view: 'stage-4.4' });
    expect(t.stations.find((s) => s.id === 'stage-4.5-ranking')).toMatchObject({ status: 'available', view: 'stage-4.5-ranking', selected: true });
    expect(t.stations.find((s) => s.id === 'stage-4.6')).toMatchObject({ status: 'available', sub: 'group quanta by hand', preview: true });
    expect(t.stations.find((s) => s.id === 'stage-4.7')).toMatchObject({ status: 'idle', sub: 'confirm quanta in 4.5 first', preview: true });
    expect(t.stations.find((s) => s.id === 'stage-4.8')).toMatchObject({ status: 'available', sub: 'after 4.7 · facts + placement', preview: true });
    expect(buildTrack(detail(built), 'stage-4.5', 5).stations.filter((s) => s.id.startsWith('stage-4.5-')).map((s) => [s.status, s.sub]))
      .toEqual(Array.from({ length: 9 }, () => ['locked', 'accept in 4.4 first']));
  });

  it('folds 4.4 into done only when the accepted revision has a usable LLM review', () => {
    const accepted = [{ id: 'REV-1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }];
    const stage44 = (over: Partial<RunDetail>) => buildTrack(detail({ ...built, ...over }), 'stage-4.5', 5).stations.find((s) => s.id === 'stage-4.4');
    const review = (status: string, revision = 1) => ({ revision, status, findings: [] }) as any;
    expect(stage44({ llmReview: review('PROPOSED') })).toMatchObject({ status: 'waiting', sub: 'human review needed' });
    expect(stage44({ reviews: accepted })).toMatchObject({ status: 'available', sub: 'accepted · no LLM review' });
    expect(stage44({ reviews: accepted, llmReview: review('UNAVAILABLE') })).toMatchObject({ status: 'available' });
    expect(stage44({ reviews: accepted, llmReview: review('PROPOSED', 0) })).toMatchObject({ status: 'available' });
    expect(stage44({ reviews: accepted, llmReview: review('PROPOSED') })).toMatchObject({ status: 'done', sub: 'reviewed · accepted' });
    expect(stage44({ reviews: [{ ...accepted[0]!, decision: 'reject' }], llmReview: review('PROPOSED') })).toMatchObject({ status: 'failed' });
  });

  it('spreads 4.5 into its nine steps per round (review, then decide), from GET .../quantum', () => {
    const accepted = [{ id: 'REV-1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: '2026-12-01T00:00:00Z', stopped: 'no_issues', openIssueIds: [] }];
    const reviewed = detail({ ...built, reviews: accepted });
    const quantum = (status: QuantumStatus | null, view = 'stage-4.5') => buildTrack(reviewed, view as any, 5, { quantum: status }).stations.filter((s) => s.id.startsWith('stage-4.5-'));
    expect(quantum(null).map((s) => s.name)).toEqual(['Characteristics', 'Modes', 'ISO labels', 'Data rules', 'Record', 'Candidates', 'Count', 'UIs & DBs', 'Select']);
    expect(quantum(null).map((s) => [s.status, s.sub])).toEqual([
      ['available', 'round 1 · ranked'], ['available', 'round 1 · modes'], ['available', 'round 1 · labels'], ['available', 'round 1 · data rules'],
      ['available', 'round 1 · record'], ['idle', 'after recording'], ['idle', 'after recording'], ['idle', 'after recording'], ['idle', 'after recording'],
    ]);
    expect(quantum(null).find((s) => s.selected)?.id).toBe('stage-4.5-ranking');
    expect(resolveView('stage-4.5-candidates', reviewed)).toBe('stage-4.5-candidates');

    const recorded = quantum(quantumStatus([{ recorded: true }]));
    expect(recorded.slice(4).map((s) => [s.status, s.sub, s.selected])).toEqual([
      ['done', 'round 1 recorded', false], ['available', 'round 1 · candidates', true], ['available', 'optional · LLM', false],
      ['available', 'optional · LLM', false], ['available', 'guard and confirm', false],
    ]);
    const confirmed = quantum(quantumStatus([{ recorded: true }], 'CURRENT'));
    expect(confirmed.slice(4).map((s) => s.sub)).toEqual(['round 1 recorded', 'selection confirmed', 'optional · LLM', 'optional · LLM', 'selection confirmed']);
    expect(confirmed.find((s) => s.selected)?.id).toBe('stage-4.5-select');

    // Feedback opens round 2: its review is open again and the candidates wait for it.
    const round2 = quantumStatus([{ recorded: true }, { recorded: false, feedback: 'REL3 is ASYNC' }]);
    expect(quantum(round2).map((s) => [s.status, s.sub]).filter((_, i) => i === 0 || i === 5)).toEqual([['available', 'round 2 · ranked'], ['idle', 'after recording']]);
    const looped = buildTrack(reviewed, 'stage-4.5', 5, { quantum: round2 });
    expect(looped.loop).toEqual({ from: looped.stations.findIndex((s) => s.id === 'stage-4.5-ranking'), to: looped.stations.findIndex((s) => s.id === 'stage-4.5-select'), label: '↻ feedback · round 2' });
    expect(quantum(quantumStatus([{ recorded: true }, { recorded: true }], 'STALE')).map((s) => [s.status, s.sub]).filter((_, i) => i === 4 || i === 8))
      .toEqual([['done', 'round 2 recorded'], ['waiting', 'selection stale']]);

    // Folded, the stage says where the round is.
    const folded = (status: QuantumStatus | null) => buildTrack(reviewed, 'result', 5, { quantum: status }).stations.find((s) => s.id === 'stage-4.5');
    expect(folded(null)).toMatchObject({ status: 'available', sub: 'review round 1' });
    expect(folded(quantumStatus([{ recorded: true }]))).toMatchObject({ status: 'available', sub: 'round 1 · candidates' });
    expect(folded(round2)).toMatchObject({ sub: 'round 2 · review' });
    expect(folded(quantumStatus([{ recorded: true }], 'CURRENT'))).toMatchObject({ status: 'done', sub: 'selection confirmed' });
    expect(folded(quantumStatus([{ recorded: true }, { recorded: true }], 'STALE'))).toMatchObject({ status: 'waiting', sub: 'selection stale' });
    expect(buildTrack(detail(built), 'result', 5).stations.find((s) => s.id === 'stage-4.5')).toMatchObject({ status: 'idle', sub: 'accept in 4.4 first' });

    // A status of an older revision does not count for the current one.
    expect(folded({ ...quantumStatus([{ recorded: true }], 'CURRENT'), revision: 0 })).toMatchObject({ sub: 'review round 1' });
  });

  it('spreads 4.4 into LLM review then Human review, opening each as its record appears', () => {
    const quality = (d: ReturnType<typeof detail>, view: string) => buildTrack(d, view as any, 5).stations.filter((s) => s.id.startsWith('stage-4.4-')).map((s) => [s.status, s.sub, s.selected]);
    expect(quality(detail(built), 'stage-4.4')).toEqual([['available', 'run review', true], ['waiting', 'awaiting decision', false]]);
    const llmReview = { revision: 1, status: 'PROPOSED', findings: [{}, {}], loop: { gate: 'PASSED' } } as any;
    expect(quality(detail({ ...built, llmReview }), 'stage-4.4')).toEqual([['done', 'gate passed · 2 findings', false], ['waiting', 'awaiting decision', true]]);
    const accepted = [{ id: 'V1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }];
    expect(quality(detail({ ...built, llmReview, reviews: accepted }), 'stage-4.4-llm')).toEqual([['done', 'gate passed · 2 findings', true], ['done', 'accepted · rev 1', false]]);
    expect(quality(detail({ ...built, reviews: accepted }), 'stage-4.4-decision')[0]).toEqual(['idle', 'skipped', false]);
    expect(resolveView('stage-4.4-llm', detail(built))).toBe('stage-4.4-llm');
  });

  it('opens 4.6 after acceptance and says where its quanta will come from', () => {
    const style = (d: RunDetail | null) => buildTrack(d, 'stage-4.6', 5).stations.find((s) => s.id === 'stage-4.6');
    expect(style(built)).toMatchObject({ status: 'idle', sub: 'waiting for DACN review', selected: true, preview: true });
    const accepted = [{ id: 'REV-1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }];
    expect(style(detail({ ...built, reviews: [{ ...accepted[0]!, decision: 'reject' }] }))).toMatchObject({ status: 'failed', sub: 'revise DACN first' });
    expect(style(detail({ ...built, reviews: accepted }))).toMatchObject({ status: 'available', sub: 'group quanta by hand' });
    const confirmed = buildTrack(detail({ ...built, reviews: accepted }), 'stage-4.6', 5, { quantum: quantumStatus([{ recorded: true }], 'CURRENT') });
    expect(confirmed.stations.find((s) => s.id === 'stage-4.6')).toMatchObject({ sub: 'quanta confirmed · compute' });
    const stale = buildTrack(detail({ ...built, reviews: accepted }), 'stage-4.6', 5, { quantum: quantumStatus([{ recorded: true }], 'STALE') });
    expect(stale.stations.find((s) => s.id === 'stage-4.6')).toMatchObject({ sub: 'group quanta by hand' });
  });

  it('opens 4.7 once the accepted revision has a CURRENT 4.5 selection, before GET .../integration answers', () => {
    const accepted = [{ id: 'REV-1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }];
    const integration = (status: QuantumStatus | null) => buildTrack(detail({ ...built, reviews: accepted }), 'stage-4.7', 5, { quantum: status }).stations.find((s) => s.id === 'stage-4.7');
    expect(integration(null)).toMatchObject({ status: 'idle', sub: 'confirm quanta in 4.5 first', selected: true });
    expect(integration(quantumStatus([{ recorded: true }], 'CURRENT'))).toMatchObject({ status: 'available', sub: 'quanta confirmed · integrate' });
    expect(integration(quantumStatus([{ recorded: true }], 'STALE'))).toMatchObject({ status: 'idle' });
    expect(resolveView('stage-4.7', built)).toBe('stage-4.7');
  });

  it('opens 4.8 once the revision is accepted; before GET .../deployment answers', () => {
    const deployment = (d: RunDetail | null) => buildTrack(d, 'stage-4.8', 5).stations.find((s) => s.id === 'stage-4.8');
    expect(deployment(built)).toMatchObject({ status: 'idle', sub: 'waiting for DACN review', selected: true });
    const review = { id: 'REV-1', revision: 1, comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] };
    expect(deployment(detail({ ...built, reviews: [{ ...review, decision: 'reject' as const }] }))).toMatchObject({ status: 'failed', sub: 'revise DACN first' });
    expect(deployment(detail({ ...built, reviews: [{ ...review, decision: 'accept' as const }] }))).toMatchObject({ status: 'available', sub: 'after 4.7 · facts + placement' });
  });

  it('draws 4.4 to 4.8 as previews of unreleased stages: reachable, with the lock', () => {
    const folded = buildTrack(built, 'result', 5);
    expect(folded.stations.filter((s) => s.preview).map((s) => s.id)).toEqual(['stage-4.4', 'stage-4.5', 'stage-4.6', 'stage-4.7', 'stage-4.8']);
    expect(folded.stations.filter((s) => s.status === 'locked').every((s) => !s.preview)).toBe(true);
    expect(folded.released).toBe(folded.stations.findIndex((s) => s.id === 'stage-4.8'));
    expect(buildTrack(built, 'stage-4.4-llm', 5).bracket).toMatchObject({ label: 'STAGE 4.4 · COMPONENT REFINEMENT & HUMAN REVIEW', preview: true });
    expect(buildTrack(built, 'stage-4.5', 5).bracket).toMatchObject({ preview: true });
    expect(buildTrack(built, 'result', 5).bracket?.preview).toBeUndefined();
  });
});
