import type { RunDetail } from '../api/types';
import { quantumProgress, substepState } from './quantum';
import { currentRefinementStep, refinementProgress, refinementState } from './refinement';
import { QUANTUM_SUBSTEPS, REFINEMENT_SUBSTEPS, STAGES, type StageMeta } from './stages';
import { revisionsOf, rowOf, statusOf, type StepStatus } from './status';
import { stepMeta, type StepKey } from './steps';
import { viewOfStep, type ViewId } from './views';
import { plural } from './format';

// The stations of the journey for one screen (layout/Track.tsx draws them). Only the stage in
// focus is spread into its steps; any other released stage is one square station, and a stage
// that is not released is a locked one (a preview when its screens already work).

export type StationStatus = StepStatus | 'locked' | 'available';
export type SubTone = 'muted' | 'wait' | 'accent' | 'bad';

export interface Station {
  id: string;
  /** Where a click goes. */
  view: ViewId;
  /** Text inside the marker: the step number, or the report section of a stage. */
  mark: string;
  shape: 'step' | 'stage';
  name: string;
  sub: string;
  subTone: SubTone;
  status: StationStatus;
  selected: boolean;
  /** A stage that is not released but can be opened already (stages.ts `integrated`): drawn with the lock. */
  preview?: boolean;
}

export interface TrackModel {
  stations: Station[];
  /** The stage whose steps are spread out, as station indexes. */
  bracket: { from: number; to: number; label: string; preview?: boolean } | null;
  /** Steps 5-7, when they are on the track. */
  loop: { from: number; to: number; label: string } | null;
  /** Index of the last station the run has reached; -1 before step 0. */
  reached: number;
  /** Index of the last released station. */
  released: number;
}

interface Figure { sub: string; tone: SubTone }

const first = (summary: string | undefined) => summary?.split(',')[0]?.trim() ?? '';

/** The line under a step's name: what the step produced, or that it runs, waits or failed. */
function figure(detail: RunDetail, key: StepKey, totalReq: number | null): Figure {
  const status = statusOf(detail, key);
  if (status === 'running') return { sub: 'running', tone: 'accent' };
  if (status === 'failed') return { sub: 'failed', tone: 'bad' };

  if (key === '0-input') return { sub: totalReq === null ? first(rowOf(detail, key)?.summary) : `${totalReq} req`, tone: 'muted' };
  if (key === '1-clarify') {
    if (!rowOf(detail, key)) return { sub: '', tone: 'muted' };
    const asked = detail.issues.filter((i) => i.question !== null).length;
    return status === 'waiting' ? { sub: `${plural(asked, 'question')} · awaiting BA`, tone: 'wait' } : { sub: plural(asked, 'question'), tone: 'muted' };
  }
  if (key === '8-render') return { sub: '◆ Initial component', tone: status === 'done' ? 'accent' : 'muted' };
  if (key === '9-review') {
    if (status === 'waiting') return { sub: 'awaiting review', tone: 'wait' };
    const latest = detail.reviews.filter((r) => r.revision === detail.package?.revision).at(-1);
    if (!latest) return { sub: '', tone: 'muted' };
    return latest.decision === 'accept' ? { sub: 'accepted', tone: 'muted' } : { sub: 'rejected', tone: 'bad' };
  }
  if (stepMeta(key)!.loop) {
    const revs = revisionsOf(detail, key);
    const summary = revs.length ? rowOf(detail, key, revs.at(-1))?.summary : undefined;
    return { sub: first(summary).replace(/^-> /, '→ '), tone: 'muted' };
  }
  return { sub: first(rowOf(detail, key)?.summary), tone: 'muted' };
}

/** The stage a run has got to: 4.3 once anything after step 1 ran or the build phase started. */
function runStage(detail: RunDetail | null): string {
  if (!detail) return '4.2';
  const beyondClarify = (detail.summary?.rows ?? []).some((r) => !['0-input', '1-clarify'].includes(r.step.split('@')[0]!));
  return detail.phase === 'build' || beyondClarify ? '4.3' : '4.2';
}

function stageStatus(detail: RunDetail | null, steps: StepKey[]): StepStatus {
  if (!detail) return 'idle';
  const all = steps.map((k) => statusOf(detail, k));
  for (const s of ['failed', 'running', 'waiting'] as const) if (all.includes(s)) return s;
  return all.every((s) => s === 'done') ? 'done' : 'idle';
}

/** A stage that is not released: locked, with the diagram it will hand over when it draws one. */
function lockedStation(stage: StageMeta, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const selected = view === id;
  return {
    id, view: id, mark: stage.sec, shape: 'stage', name: stage.short,
    sub: stage.diagram ? `◆ ${stage.diagram}` : 'not released', subTone: selected ? 'accent' : 'muted',
    status: 'locked', selected,
  };
}

/** Stage 4.4 folded: done only when the accepted revision also has a usable LLM review. */
function refinementStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = refinementProgress(detail);
  const reviewed = p.llm?.status === 'PROPOSED';
  const [status, sub, subTone]: [StationStatus, string, SubTone] = p.revision === null ? ['idle', 'connected demo', 'muted']
    : p.decision === 'reject' ? ['failed', 'DACN review rejected', 'bad']
    : p.decision === 'accept' ? (reviewed ? ['done', 'reviewed · accepted', 'accent'] : ['available', 'accepted · no LLM review', 'wait'])
    : ['waiting', 'human review needed', 'wait'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** Stage 4.5 folded: open once 4.4 accepted the revision, done when Quantum returned candidates. */
function quantumStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail);
  const [status, sub, subTone]: [StationStatus, string, SubTone] = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : p.optimized ? ['done', 'Quantum candidates ready', 'accent']
    : ['available', quantumLine(detail), 'accent'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

function quantumLine(detail: RunDetail | null): string {
  const p = quantumProgress(detail);
  return p.reviewed ? 'reviewed in Quantum' : p.imported ? 'imported · review in Quantum' : p.sent ? 'sent · waiting for import' : 'handoff ready';
}

/** A released stage that is not in focus: one station for all its steps. */
function foldedStation(stage: StageMeta, detail: RunDetail | null): Station {
  const status = stageStatus(detail, stage.steps);
  const range = `${stepMeta(stage.steps[0]!)!.n}–${stepMeta(stage.steps.at(-1)!)!.n}`;
  const sub = status === 'done' ? `${range} · done`
    : status === 'running' ? 'running'
    : status === 'failed' ? 'failed'
    : status === 'waiting' ? (stage.sec === '4.2' ? 'awaiting BA' : 'awaiting review')
    : stage.diagram ? `◆ ${stage.diagram}` : `steps ${range}`;
  const subTone: SubTone = status === 'waiting' ? 'wait' : status === 'failed' ? 'bad' : status === 'running' ? 'accent' : 'muted';
  return { id: `stage-${stage.sec}`, view: foldedTarget(stage, detail), mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: false };
}

/** Where a click on a folded stage goes: the screen of that stage that has most to show. */
function foldedTarget(stage: StageMeta, detail: RunDetail | null): ViewId {
  if (!detail) return 'new';
  if (stage.sec === '4.2') return rowOf(detail, '1-clarify') ? '1-clarify' : '0-input';
  if (detail.model) return 'result';
  const lastRun = [...stage.steps].reverse().find((k) => statusOf(detail, k) !== 'idle');
  return viewOfStep(lastRun ?? stage.steps[0]!);
}

/** A step of the stage in focus. Before a run exists, step 0 is the one being worked on. */
function stepStation(key: StepKey, detail: RunDetail | null, view: ViewId, totalReq: number | null): Station {
  const meta = stepMeta(key)!;
  const target = viewOfStep(key);
  const base = { id: key, mark: String(meta.n), shape: 'step' as const, name: meta.short };
  if (!detail) {
    const sub = key !== '0-input' ? 'not run' : totalReq === null ? 'choose input' : `${totalReq} req`;
    return { ...base, view: 'new', sub, subTone: 'muted', status: 'idle', selected: key === '0-input' };
  }
  const fig = figure(detail, key, totalReq);
  // Steps 8 and 9 share the result screen; the diagram's station is the one marked.
  const selected = target === view && !(key === '9-review' && view === 'result');
  return { ...base, view: target, sub: fig.sub, subTone: fig.tone, status: statusOf(detail, key), selected };
}

export function buildTrack(detail: RunDetail | null, view: ViewId, totalReq: number | null): TrackModel {
  const quantumFocus = view === 'stage-4.5' || QUANTUM_SUBSTEPS.some((step) => step.view === view);
  const refinementFocus = view === 'stage-4.4' || REFINEMENT_SUBSTEPS.some((step) => step.view === view);
  const inFocus = quantumFocus ? '4.5' : refinementFocus ? '4.4' : STAGES.find((s) => s.steps.some((k) => viewOfStep(k) === view))?.sec ?? (view === 'new' ? '4.2' : runStage(detail));
  const stations: Station[] = [];
  let bracket: TrackModel['bracket'] = null;

  for (const stage of STAGES) {
    if (stage.sec === '4.4' && refinementFocus) {
      const from = stations.length;
      const progress = refinementProgress(detail);
      for (const step of REFINEMENT_SUBSTEPS) {
        const { state, sub } = refinementState(step.key, progress);
        stations.push({
          id: step.view, view: step.view, mark: step.mark, shape: 'step', name: step.name, sub, status: state,
          subTone: state === 'waiting' ? 'wait' : state === 'failed' ? 'bad' : state === 'available' || state === 'done' ? 'accent' : 'muted',
          selected: view === step.view || (view === 'stage-4.4' && step.key === currentRefinementStep(progress)),
        });
      }
      bracket = { from, to: stations.length - 1, label: `STAGE 4.4 · ${stage.name.toUpperCase()}`, preview: !stage.released };
    }
    else if (stage.sec === '4.5' && quantumFocus) {
      const from = stations.length;
      for (const [index, step] of QUANTUM_SUBSTEPS.entries()) stations.push(quantumStation(step, index, detail, view));
      bracket = { from, to: stations.length - 1, label: `STAGE 4.5 · ${stage.name.toUpperCase()}`, preview: !stage.released };
    }
    else if (stage.integrated) stations.push(stage.sec === '4.4' ? refinementStation(stage, detail, view) : quantumStageStation(stage, detail, view));
    else if (!stage.released) stations.push(lockedStation(stage, view));
    else if (stage.sec !== inFocus) stations.push(foldedStation(stage, detail));
    else {
      const from = stations.length;
      for (const key of stage.steps) stations.push(stepStation(key, detail, view, totalReq));
      bracket = { from, to: stations.length - 1, label: `STAGE ${stage.sec} · ${stage.name.toUpperCase()}` };
    }
  }

  const reachedStatuses: StationStatus[] = ['done', 'running', 'waiting', 'failed'];
  return {
    stations,
    bracket,
    loop: loopOf(stations, detail),
    reached: stations.reduce((last, s, i) => (reachedStatuses.includes(s.status) ? i : last), -1),
    released: stations.reduce((last, s, i) => (s.status === 'locked' ? last : i), -1),
  };
}

function quantumStation(step: (typeof QUANTUM_SUBSTEPS)[number], index: number, detail: RunDetail | null, view: ViewId): Station {
  const selected = view === step.view || (view === 'stage-4.5' && index === 0);
  const { state, sub } = substepState(step.key, quantumProgress(detail));
  const status: StationStatus = state;
  return {
    id: step.view, view: step.view, mark: step.mark, shape: 'step', name: step.name, sub,
    subTone: state === 'waiting' ? 'wait' : state === 'failed' ? 'bad' : state === 'available' || state === 'done' ? 'accent' : 'muted',
    status, selected,
  };
}

/** The arc over steps 5-7, labelled with the revisions the loop went through. */
function loopOf(stations: Station[], detail: RunDetail | null): TrackModel['loop'] {
  // Stage 4.5: step 6 loops back to step 2 with the reviewer's feedback.
  const mapping = stations.findIndex((s) => s.id === 'stage-4.5-mapping');
  const candidates = stations.findIndex((s) => s.id === 'stage-4.5-candidates');
  if (mapping >= 0 && candidates >= 0) {
    const round = quantumProgress(detail).round;
    return { from: mapping, to: candidates, label: round > 1 ? `↻ feedback · round ${round}` : '↻ feedback loop' };
  }
  const from = stations.findIndex((s) => s.id === '5-interactions');
  const to = stations.findIndex((s) => s.id === '7-restructure');
  if (from < 0 || to < 0) return null;
  const revs = detail ? revisionsOf(detail, '5-interactions') : [];
  return { from, to, label: revs.length > 1 ? `↻ rev ${revs.join(' → ')}` : '↻ loop' };
}
