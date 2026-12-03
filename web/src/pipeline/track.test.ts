import { describe, expect, it } from 'vitest';
import type { Row, RunDetail } from '../api/types';
import { buildTrack } from './track';
import { resolveView } from './views';

// The track is built from a run's summary rows alone, so it is tested on hand-written details.

const row = (step: string, summary = 's', ok = true): Row => ({ step, ok, summary, calls: 1, findings: '-', prompt: 1, completion: 1, reasoning: null, ms: 1 });
const detail = (over: Partial<RunDetail>): RunDetail => ({
  run: 'r1', state: 'done', phase: 'build', startedAt: null, revision: null, stopped: null, decision: null,
  summary: { rows: [], loop: null }, issues: [], answers: null, model: null, hasSvg: false, findings: [], package: null, reviews: [], llmReview: null, log: '', job: null,
  ...over,
});
const ISSUE = { id: 'I1', kind: 'business_gap', requirementIds: ['R1'], summary: 's', affects: 'a', question: 'q?', neededBy: 'component_modelling' };
const built = detail({
  summary: { loop: null, rows: ['0-input', '1-clarify', '2-workflows', '3-components', '4-mapping', '5-interactions@rev0', '6-characteristics@rev0', '7-restructure@rev0', '5-interactions@rev1', '6-characteristics@rev1', '8-render'].map((s) => row(s, '3 rel, 10 scenarios')) },
  model: { revision: 1, stopped: 'no_issues', openIssueIds: [], components: [], relationships: [] },
  package: { revision: 1, rendered: true, stopped: 'no_issues', openIssueIds: [] },
  hasSvg: true,
});

describe('buildTrack', () => {
  it('before a run: 4.4 and 4.5 are connected demo stages; later stages remain locked', () => {
    const t = buildTrack(null, 'new', 5);
    expect(t.stations.map((s) => s.id)).toEqual(['0-input', '1-clarify', 'stage-4.3', 'stage-4.4', 'stage-4.5', 'stage-4.6', 'stage-4.7', 'stage-4.8']);
    expect(t.stations[0]).toMatchObject({ selected: true, sub: '5 req', status: 'idle' });
    expect(t.stations[3]).toMatchObject({ id: 'stage-4.4', status: 'idle', view: 'stage-4.4' });
    expect(t.stations[4]).toMatchObject({ id: 'stage-4.5', status: 'idle', view: 'stage-4.5' });
    expect(t.stations.slice(5).every((s) => s.status === 'locked')).toBe(true);
    expect(t.stations.at(-1)).toMatchObject({ mark: '4.8', name: 'Deployment', sub: '◆ Deployment diagram', view: 'stage-4.8' });
    expect(t).toMatchObject({ reached: -1, released: 4, loop: null, bracket: { from: 0, to: 1 } });
  });

  it('a clarified run waits on the BA at step 1', () => {
    const t = buildTrack(detail({ state: 'awaiting_answers', phase: 'clarify', issues: [ISSUE], summary: { loop: null, rows: [row('0-input'), row('1-clarify')] } }), '1-clarify', 5);
    expect(t.stations[1]).toMatchObject({ status: 'waiting', selected: true, sub: '1 question · awaiting BA', subTone: 'wait' });
    expect(t.reached).toBe(1);
  });

  it('a built run: 4.2 folds into one done station, steps 2-9 are spread with the loop over 5-7', () => {
    const t = buildTrack(built, 'result', 5);
    expect(t.stations.map((s) => s.id).slice(0, 9)).toEqual(['stage-4.2', '2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review']);
    expect(t.stations[0]).toMatchObject({ status: 'done', shape: 'stage', view: '1-clarify' });
    expect(t.stations[7]).toMatchObject({ selected: true, status: 'done', view: 'result' });
    expect(t.stations[8]).toMatchObject({ selected: false, status: 'waiting', sub: 'awaiting review' });
    expect(t.loop).toEqual({ from: 4, to: 6, label: '↻ rev 0 → 1' });
    expect(t).toMatchObject({ reached: 9, released: 10 });
  });

  it('unlocks the Quantum handoff only after acceptance of the exact current revision', () => {
    const reviewed = detail({
      ...built,
      reviews: [{ id: 'REV-1', revision: 1, decision: 'accept', comment: 'Reviewed', reviewedAt: '2026-12-01T00:00:00Z', stopped: 'no_issues', openIssueIds: [] }],
    });
    const t = buildTrack(reviewed, 'stage-4.5', 5);
    expect(t.stations.find((s) => s.id === 'stage-4.4')).toMatchObject({ status: 'available', sub: 'accepted · no LLM review', view: 'stage-4.4' });
    expect(t.stations.find((s) => s.id === 'stage-4.5-handoff')).toMatchObject({ status: 'available', view: 'stage-4.5-handoff', selected: true });
    expect(t.stations.find((s) => s.id === 'stage-4.6')?.status).toBe('locked');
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

  it('draws 4.4 and 4.5 as previews of unreleased stages: reachable, with the lock', () => {
    const folded = buildTrack(built, 'result', 5);
    expect(folded.stations.filter((s) => s.preview).map((s) => s.id)).toEqual(['stage-4.4', 'stage-4.5']);
    expect(folded.stations.filter((s) => s.status === 'locked').every((s) => !s.preview)).toBe(true);
    expect(folded.released).toBe(folded.stations.findIndex((s) => s.id === 'stage-4.5'));
    expect(buildTrack(built, 'stage-4.4-llm', 5).bracket).toMatchObject({ label: 'STAGE 4.4 · COMPONENT REFINEMENT & HUMAN REVIEW', preview: true });
    expect(buildTrack(built, 'stage-4.5', 5).bracket).toMatchObject({ preview: true });
    expect(buildTrack(built, 'result', 5).bracket?.preview).toBeUndefined();
  });

  it('looking at an unreleased stage keeps the run where it is and selects the locked station', () => {
    const t = buildTrack(built, 'stage-4.8', 5);
    expect(t.stations.find((s) => s.selected)).toMatchObject({ id: 'stage-4.8', status: 'locked' });
    expect(t.stations[1]!.id).toBe('2-workflows');
  });

  it('marks the step a running job is on, and a failed step', () => {
    const running = buildTrack(detail({ state: 'running', summary: { loop: null, rows: [row('0-input'), row('1-clarify'), row('2-workflows')] } }), '3-components', 5);
    expect(running.stations.find((s) => s.id === '3-components')).toMatchObject({ status: 'running', sub: 'running' });
    const failed = buildTrack(detail({ state: 'failed', summary: { loop: null, rows: [row('0-input'), row('1-clarify'), row('2-workflows', 's', false)] } }), '2-workflows', 5);
    expect(failed.stations.find((s) => s.id === '2-workflows')).toMatchObject({ status: 'failed', subTone: 'bad' });
  });
});

describe('resolveView', () => {
  it('follows the run when the address names no screen', () => {
    expect(resolveView('overview', detail({ state: 'awaiting_answers', phase: 'clarify' }))).toBe('1-clarify');
    expect(resolveView('overview', built)).toBe('result');
    expect(resolveView('overview', detail({ state: 'running', summary: { loop: null, rows: [row('0-input'), row('1-clarify'), row('2-workflows')] } }))).toBe('3-components');
    expect(resolveView('overview', detail({ state: 'failed', summary: { loop: null, rows: [row('0-input'), row('1-clarify')] } }))).toBe('1-clarify');
  });

  it('keeps a named screen, sends steps 8 and 9 to the result, and ignores unknown names', () => {
    expect(resolveView('4-mapping', built)).toBe('4-mapping');
    expect(resolveView('9-review', built)).toBe('result');
    expect(resolveView('stage-4.8', built)).toBe('stage-4.8');
    expect(resolveView('stage-4.5-candidates', built)).toBe('stage-4.5-candidates');
    expect(resolveView('stage-4.3', built)).toBe('result');
    expect(resolveView('nope', built)).toBe('result');
  });
});
