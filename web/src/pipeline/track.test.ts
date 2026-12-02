import { describe, expect, it } from 'vitest';
import type { Row, RunDetail } from '../api/types';
import { buildTrack } from './track';
import { resolveView } from './views';

// The track is built from a run's summary rows alone, so it is tested on hand-written details.

const row = (step: string, summary = 's', ok = true): Row => ({ step, ok, summary, calls: 1, findings: '-', prompt: 1, completion: 1, reasoning: null, ms: 1 });
const detail = (over: Partial<RunDetail>): RunDetail => ({
  run: 'r1', state: 'done', phase: 'build', startedAt: null, revision: null, stopped: null, decision: null,
  summary: { rows: [], loop: null }, issues: [], answers: null, model: null, hasSvg: false, findings: [], package: null, reviews: [], log: '', job: null,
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
  it('before a run: stage 4.2 spread out, 4.3 one station, the five unreleased stages locked', () => {
    const t = buildTrack(null, 'new', 5);
    expect(t.stations.map((s) => s.id)).toEqual(['0-input', '1-clarify', 'stage-4.3', 'stage-4.4', 'stage-4.5', 'stage-4.6', 'stage-4.7', 'stage-4.8']);
    expect(t.stations[0]).toMatchObject({ selected: true, sub: '5 req', status: 'idle' });
    expect(t.stations.slice(3).every((s) => s.status === 'locked')).toBe(true);
    expect(t.stations.at(-1)).toMatchObject({ mark: '4.8', name: 'Deployment', sub: '◆ Deployment diagram', view: 'stage-4.8' });
    expect(t).toMatchObject({ reached: -1, released: 2, loop: null, bracket: { from: 0, to: 1 } });
  });

  it('a clarified run waits on the Solution Architect at step 1', () => {
    const t = buildTrack(detail({ state: 'awaiting_answers', phase: 'clarify', issues: [ISSUE], summary: { loop: null, rows: [row('0-input'), row('1-clarify')] } }), '1-clarify', 5);
    expect(t.stations[1]).toMatchObject({ status: 'waiting', selected: true, sub: '1 question · awaiting Solution Architect', subTone: 'wait' });
    expect(t.reached).toBe(1);
  });

  it('a built run: 4.2 folds into one done station, steps 2-9 are spread with the loop over 5-7', () => {
    const t = buildTrack(built, 'result', 5);
    expect(t.stations.map((s) => s.id).slice(0, 9)).toEqual(['stage-4.2', '2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review']);
    expect(t.stations[0]).toMatchObject({ status: 'done', shape: 'stage', view: '1-clarify' });
    expect(t.stations[7]).toMatchObject({ selected: true, status: 'done', view: 'result' });
    expect(t.stations[8]).toMatchObject({ selected: false, status: 'waiting', sub: 'awaiting review' });
    expect(t.loop).toEqual({ from: 4, to: 6, label: '↻ rev 0 → 1' });
    expect(t).toMatchObject({ reached: 8, released: 8 });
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
    expect(resolveView('stage-4.3', built)).toBe('result');
    expect(resolveView('nope', built)).toBe('result');
  });
});
