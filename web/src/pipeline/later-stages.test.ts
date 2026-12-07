import { describe, expect, it } from 'vitest';
import type { DeploymentStatus, IntegrationStatus, StyleStatus } from '../api/types';
import { buildTrack, type StageStatuses } from './track';
import { built, detail } from './track.fixtures';

// Stations 4.6, 4.7 and 4.8 from GET .../style, .../integration and .../deployment, and the bracket over a folded stage on screen.

const accepted = detail({ ...built, reviews: [{ id: 'REV-1', revision: 1, decision: 'accept', comment: null, reviewedAt: 'x', stopped: 'no_issues', openIssueIds: [] }] });

type Decision = { decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED'; provisional?: boolean; current?: boolean };
const decisions = (list: Decision[]) => list.map((d) => ({ provisional: false, current: true, ...d }));

/** GET .../integration of revision 1: computed or not, STALE, with decisions. */
const integration = (over: { computed?: boolean; selection?: boolean; stale?: boolean; decisions?: Decision[]; revision?: number } = {}): IntegrationStatus => ({
  revision: over.revision ?? 1, accepted: true, reason: null,
  readiness: { selectionId: over.selection === false ? null : 'SEL-1', groups: [], style: null },
  output: over.computed ? ({ computedAt: 't' } as IntegrationStatus['output']) : null,
  findings: [], stale: over.stale ?? false, staleFinding: null, resolutions: [], decisions: decisions(over.decisions ?? []) as IntegrationStatus['decisions'],
});

/** GET .../deployment of revision 1. */
const deployment = (over: { computed?: boolean; integrated?: boolean; integrationStale?: boolean; stale?: boolean; decisions?: Decision[] } = {}): DeploymentStatus => ({
  revision: 1, accepted: true, reason: null,
  integration: { computed: over.integrated ?? true, decision: null, approved: false, provisional: false, stale: over.integrationStale ?? false, note: null },
  computedAt: over.computed ? 't' : null, stale: over.stale ?? false,
  decisions: decisions(over.decisions ?? []), model: null,
} as unknown as DeploymentStatus);

const station = (id: string, statuses: StageStatuses, view = 'result') =>
  buildTrack(accepted, view as never, 5, statuses).stations.find((s) => s.id === id)!;
const line = (id: string, statuses: StageStatuses) => { const s = station(id, statuses); return [s.status, s.sub]; };

describe('stage 4.7 station', () => {
  it('says not computed, computed, STALE, approved or rejected', () => {
    expect(line('stage-4.7', { integration: integration() })).toEqual(['available', 'not computed']);
    expect(station('stage-4.7', { integration: integration() }).subTone).toBe('wait');
    expect(line('stage-4.7', { integration: integration({ selection: false }) })).toEqual(['idle', 'confirm quanta in 4.5 first']);
    expect(line('stage-4.7', { integration: integration({ computed: true }) })).toEqual(['waiting', 'computed · decide']);
    expect(line('stage-4.7', { integration: integration({ computed: true, stale: true, decisions: [{ decision: 'HUMAN_APPROVED', current: false }] }) }))
      .toEqual(['waiting', 'STALE · compute again']);
    expect(line('stage-4.7', { integration: integration({ computed: true, decisions: [{ decision: 'HUMAN_APPROVED' }] }) })).toEqual(['done', 'approved']);
    expect(line('stage-4.7', { integration: integration({ computed: true, decisions: [{ decision: 'HUMAN_APPROVED', provisional: true }] }) }))
      .toEqual(['done', 'approved (provisional)']);
    expect(line('stage-4.7', { integration: integration({ computed: true, decisions: [{ decision: 'HUMAN_APPROVED' }, { decision: 'HUMAN_REJECTED' }] }) }))
      .toEqual(['failed', 'rejected']);
    // A decision on an earlier result does not count for the current one.
    expect(line('stage-4.7', { integration: integration({ computed: true, decisions: [{ decision: 'HUMAN_APPROVED', current: false }] }) }))
      .toEqual(['waiting', 'computed · decide']);
  });

  it('ignores a status of another revision, and keeps the review gate first', () => {
    expect(line('stage-4.7', { integration: integration({ computed: true, revision: 0 }) })).toEqual(['idle', 'confirm quanta in 4.5 first']);
    const unreviewed = buildTrack(built, 'result', 5, { integration: integration({ computed: true }) }).stations.find((s) => s.id === 'stage-4.7');
    expect(unreviewed).toMatchObject({ status: 'idle', sub: 'after the 4.4 decision' });
  });
});

/** GET .../style of revision 1: computed (at `computedAt`) or not, with decisions at given times. */
const style = (over: { computedAt?: string; decisions?: { decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED'; at: string }[]; revision?: number } = {}): StyleStatus => ({
  revision: over.revision ?? 1, accepted: true,
  profile: over.computedAt ? { groupsFrom: 'stage_4_5', groups: [], notes: [], computedAt: over.computedAt } : null,
  input: null, answers: [], findings: [],
  recommendation: over.computedAt ? ({ state: 'RECOMMENDED' } as StyleStatus['recommendation']) : null,
  decisions: (over.decisions ?? []).map((d, i) => ({ id: `D${i + 1}`, decision: d.decision, l1: null, comment: null, recommendationHash: 'h', decidedAt: d.at })),
});

describe('stage 4.6 station', () => {
  it('reads the recorded style status: not computed, computed, approved or rejected', () => {
    expect(line('stage-4.6', { style: style() })).toEqual(['available', 'not computed']);
    expect(line('stage-4.6', { style: style({ computedAt: '2026-12-05T10:00:00Z' }) })).toEqual(['waiting', 'computed · decide']);
    expect(line('stage-4.6', { style: style({ computedAt: '2026-12-05T10:00:00Z', decisions: [{ decision: 'HUMAN_APPROVED', at: '2026-12-05T11:00:00Z' }] }) }))
      .toEqual(['done', 'approved']);
    expect(line('stage-4.6', { style: style({ computedAt: '2026-12-05T10:00:00Z', decisions: [{ decision: 'HUMAN_REJECTED', at: '2026-12-05T11:00:00Z' }] }) }))
      .toEqual(['failed', 'rejected']);
    // Computed again after the decision: the decision was on an earlier result.
    expect(line('stage-4.6', { style: style({ computedAt: '2026-12-05T12:00:00Z', decisions: [{ decision: 'HUMAN_APPROVED', at: '2026-12-05T11:00:00Z' }] }) }))
      .toEqual(['waiting', 'computed · decide']);
    // A status of another revision does not count.
    expect(line('stage-4.6', { style: style({ computedAt: 't', revision: 0 }) })).toEqual(['available', 'group quanta, compute']);
  });
});

describe('stage 4.8 station', () => {
  it('says whether 4.7 is computed, then not computed, computed, STALE, approved or rejected', () => {
    expect(line('stage-4.8', { deployment: deployment({ integrated: false }) })).toEqual(['idle', 'compute 4.7 first']);
    expect(line('stage-4.8', { deployment: deployment() })).toEqual(['available', 'not computed']);
    expect(line('stage-4.8', { deployment: deployment({ computed: true }) })).toEqual(['waiting', 'computed · decide']);
    expect(line('stage-4.8', { deployment: deployment({ computed: true, stale: true, decisions: [{ decision: 'HUMAN_APPROVED' }] }) })).toEqual(['waiting', 'STALE · compute again']);
    expect(line('stage-4.8', { deployment: deployment({ computed: true, decisions: [{ decision: 'HUMAN_APPROVED', provisional: true }] }) })).toEqual(['done', 'approved (provisional)']);
    expect(line('stage-4.8', { deployment: deployment({ computed: true, decisions: [{ decision: 'HUMAN_REJECTED' }] }) })).toEqual(['failed', 'rejected']);
    // 4.7 changed after the model was derived from it: STALE too, whatever was decided on 4.8.
    expect(line('stage-4.8', { deployment: deployment({ computed: true, integrationStale: true, decisions: [{ decision: 'HUMAN_APPROVED' }] }) }))
      .toEqual(['waiting', 'STALE · 4.7 changed']);
  });
});

describe('bracket over a folded stage on screen', () => {
  it('names 4.6, 4.7 and 4.8 over their own station, not stage 4.3', () => {
    for (const [view, label] of [['stage-4.6', 'STAGE 4.6 · STYLE'], ['stage-4.7', 'STAGE 4.7 · INTEGRATION'], ['stage-4.8', 'STAGE 4.8 · DEPLOYMENT']] as const) {
      const t = buildTrack(accepted, view, 5);
      const at = t.stations.findIndex((s) => s.id === view);
      expect(t.bracket).toEqual({ from: at, to: at, label });
    }
    expect(buildTrack(accepted, 'stage-4.5-review', 5).bracket?.label).toBe('STAGE 4.5 · QUANTUM');
    expect(buildTrack(accepted, 'result', 5).bracket?.label).toBe('STAGE 4.3 · INITIAL COMPONENT MODEL');
  });
});
