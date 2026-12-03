import { describe, expect, it } from 'vitest';
import type { RunDetail } from '../api/types';
import { buildTrack } from './track';
import { built, detail } from './track.fixtures';
import { resolveView } from './views';

// The stages that are not released: 4.4, 4.5 and 4.6 as previews, folded or spread into their steps.

describe('buildTrack, unreleased stages', () => {
  it('unlocks the Quantum handoff only after acceptance of the exact current revision', () => {
    const reviewed = detail({
      ...built,
      reviews: [{ id: 'REV-1', revision: 1, decision: 'accept', comment: 'Reviewed', reviewedAt: '2026-12-01T00:00:00Z', stopped: 'no_issues', openIssueIds: [] }],
    });
    const t = buildTrack(reviewed, 'stage-4.5', 5);
    expect(t.stations.find((s) => s.id === 'stage-4.4')).toMatchObject({ status: 'available', sub: 'accepted · no LLM review', view: 'stage-4.4' });
    expect(t.stations.find((s) => s.id === 'stage-4.5-handoff')).toMatchObject({ status: 'available', view: 'stage-4.5-handoff', selected: true });
    expect(t.stations.find((s) => s.id === 'stage-4.6')).toMatchObject({ status: 'available', sub: 'group quanta by hand', preview: true });
    expect(t.stations.find((s) => s.id === 'stage-4.7')?.status).toBe('locked');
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

  it('spreads 4.5 into six Quantum actions and marks one done only when a record says so', () => {
    const accepted = [{ id: 'REV-1', revision: 1, decision: 'accept' as const, comment: null, reviewedAt: '2026-12-01T00:00:00Z', stopped: 'no_issues', openIssueIds: [] }];
    const reviewed = detail({ ...built, reviews: accepted });
    const t = buildTrack(reviewed, 'stage-4.5-interactions', 5);
    const quantum = (track: ReturnType<typeof buildTrack>) => track.stations.filter((s) => s.id.startsWith('stage-4.5-'));
    expect(quantum(t).map((s) => s.name)).toEqual(['Handoff', 'Mapping', 'Interactions', 'Quality', 'Constraints', 'Candidates']);
    expect(quantum(t).map((s) => s.status)).toEqual(['available', 'idle', 'idle', 'idle', 'idle', 'idle']);
    expect(t.stations.find((s) => s.id === 'stage-4.5-interactions')).toMatchObject({ selected: true, sub: 'after handoff' });
    expect(resolveView('stage-4.5-quality', reviewed)).toBe('stage-4.5-quality');

    const handoff = { handoffId: 'h1', revision: 1, reviewId: 'REV-1', packageSha256: 'a'.repeat(64), bytes: 10, sentAt: '2026-12-01T01:00:00Z', artefactPath: 'p' };
    const sent = detail({ ...built, reviews: accepted, quantum: { handoff, receipt: null, receiptError: null, shaMatches: null } });
    expect(quantum(buildTrack(sent, 'stage-4.5', 5)).map((s) => s.status)).toEqual(['done', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting']);

    const receipt = (stages: ('IMPORTED' | 'REVIEWED' | 'OPTIMIZED')[]) => ({
      handoff_id: 'h1', stage: stages.at(-1)!, updated_at: 'x', events: stages.map((stage) => ({ stage, at: 'x' })),
      optimizer: stages.includes('OPTIMIZED') ? { candidates: 3, recommended_candidate: 'P001' } : null,
    });
    const imported = detail({ ...built, reviews: accepted, quantum: { handoff, receipt: receipt(['IMPORTED']), receiptError: null, shaMatches: true } });
    expect(quantum(buildTrack(imported, 'stage-4.5', 5)).map((s) => s.status)).toEqual(['done', 'available', 'available', 'available', 'available', 'idle']);
    const done = detail({ ...built, reviews: accepted, quantum: { handoff, receipt: receipt(['IMPORTED', 'REVIEWED', 'OPTIMIZED']), receiptError: null, shaMatches: true } });
    const finished = buildTrack(done, 'stage-4.5', 5);
    expect(quantum(finished).map((s) => s.status)).toEqual(['done', 'done', 'done', 'done', 'done', 'done']);
    expect(quantum(finished).at(-1)!.sub).toBe('lead P001 · ↻ feedback');
    expect(finished.loop).toEqual({ from: finished.stations.findIndex((s) => s.id === 'stage-4.5-mapping'), to: finished.stations.findIndex((s) => s.id === 'stage-4.5-candidates'), label: '↻ feedback loop' });

    // Feedback at step 6 opens round 2: steps 2–5 are open again, step 6 waits for the new review.
    const round2 = { ...receipt(['IMPORTED', 'REVIEWED', 'OPTIMIZED']), round: 2, stage: 'ROUND_STARTED' as const };
    round2.events.push({ stage: 'ROUND_STARTED', at: 'x', round: 2, reason: 'REL2 nên ASYNC' } as any);
    const looped = buildTrack(detail({ ...built, reviews: accepted, quantum: { handoff, receipt: round2, receiptError: null, shaMatches: true } }), 'stage-4.5', 5);
    expect(quantum(looped).map((s) => s.status)).toEqual(['done', 'available', 'available', 'available', 'available', 'idle']);
    expect(looped.loop?.label).toBe('↻ feedback · round 2');

    // A package of an older revision does not count for the current one.
    const stale = detail({ ...built, reviews: accepted, quantum: { handoff: { ...handoff, revision: 0 }, receipt: receipt(['IMPORTED', 'REVIEWED', 'OPTIMIZED']), receiptError: null, shaMatches: true } });
    expect(quantum(buildTrack(stale, 'stage-4.5', 5))[0]!.status).toBe('available');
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
    const handoff = { handoffId: 'h1', revision: 1, reviewId: 'REV-1', packageSha256: 'a', bytes: 1, sentAt: 'x', artefactPath: 'p' };
    const selection = { state: 'CONFIRMED', groups: [['C1'], ['C2']] } as any;
    const receipt = { handoff_id: 'h1', stage: 'OPTIMIZED' as const, updated_at: 'x', events: [], optimizer: { candidates: 1, quantum_count: { proposals: [], options: [], selection } } };
    expect(style(detail({ ...built, reviews: accepted, quantum: { handoff, receipt, receiptError: null, shaMatches: true } }))).toMatchObject({ sub: 'quanta confirmed · compute' });
  });

  it('draws 4.4, 4.5 and 4.6 as previews of unreleased stages: reachable, with the lock', () => {
    const folded = buildTrack(built, 'result', 5);
    expect(folded.stations.filter((s) => s.preview).map((s) => s.id)).toEqual(['stage-4.4', 'stage-4.5', 'stage-4.6']);
    expect(folded.stations.filter((s) => s.status === 'locked').every((s) => !s.preview)).toBe(true);
    expect(folded.released).toBe(folded.stations.findIndex((s) => s.id === 'stage-4.6'));
    expect(buildTrack(built, 'stage-4.4-llm', 5).bracket).toMatchObject({ label: 'STAGE 4.4 · COMPONENT REFINEMENT & HUMAN REVIEW', preview: true });
    expect(buildTrack(built, 'stage-4.5', 5).bracket).toMatchObject({ preview: true });
    expect(buildTrack(built, 'result', 5).bracket?.preview).toBeUndefined();
  });
});
