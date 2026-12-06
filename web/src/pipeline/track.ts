import type { DeploymentStatus, IntegrationStatus, QuantumStatus, RunDetail } from '../api/types';
import { quantumProgress } from './quantum';
import { QUANTUM_SUBSTEPS, REFINEMENT_SUBSTEPS, STAGES } from './stages';
import { revisionsOf, type StepStatus } from './status';
import { foldedStation, runStage, stepStation } from './track-released';
import { integratedStation, lockedStation, quantumStation, refinementStepStation } from './track-unreleased';
import { viewOfStep, type ViewId } from './views';

// The stations of the journey for one screen (layout/Track.tsx draws them). Only the stage in
// focus is spread into its steps; any other released stage is one square station, and a stage
// that is not released is a locked one (a preview when its screens already work). The stations
// themselves are built in track-released.ts and track-unreleased.ts.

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

/** What the run detail does not carry: GET .../quantum (4.5 rounds and selection), .../integration (4.7) and .../deployment (4.8). */
export interface StageStatuses {
  quantum?: QuantumStatus | null;
  integration?: IntegrationStatus | null;
  deployment?: DeploymentStatus | null;
}

export function buildTrack(detail: RunDetail | null, view: ViewId, totalReq: number | null, statuses: StageStatuses = {}): TrackModel {
  const quantum = statuses.quantum ?? null;
  const quantumFocus = view === 'stage-4.5' || QUANTUM_SUBSTEPS.some((step) => step.view === view);
  const refinementFocus = view === 'stage-4.4' || REFINEMENT_SUBSTEPS.some((step) => step.view === view);
  const inFocus = quantumFocus ? '4.5' : refinementFocus ? '4.4' : STAGES.find((s) => s.steps.some((k) => viewOfStep(k) === view))?.sec ?? (view === 'new' ? '4.2' : runStage(detail));
  const stations: Station[] = [];
  let bracket: TrackModel['bracket'] = null;

  for (const stage of STAGES) {
    if (stage.sec === '4.4' && refinementFocus) {
      const from = stations.length;
      for (const step of REFINEMENT_SUBSTEPS) stations.push(refinementStepStation(step, detail, view));
      bracket = { from, to: stations.length - 1, label: `STAGE 4.4 · ${stage.name.toUpperCase()}`, preview: !stage.released };
    }
    else if (stage.sec === '4.5' && quantumFocus) {
      const from = stations.length;
      for (const step of QUANTUM_SUBSTEPS) stations.push(quantumStation(step, detail, view, quantum));
      // Two stations right of the middle: the full name would run into the legend on the right.
      bracket = { from, to: stations.length - 1, label: `STAGE 4.5 · ${stage.short.toUpperCase()}`, preview: !stage.released };
    }
    else if (stage.integrated) stations.push(integratedStation(stage, detail, view, statuses));
    else if (!stage.released) stations.push(lockedStation(stage, view));
    else if (stage.sec !== inFocus) stations.push(foldedStation(stage, detail));
    else {
      const from = stations.length;
      for (const key of stage.steps) stations.push(stepStation(key, detail, view, totalReq));
      bracket = { from, to: stations.length - 1, label: `STAGE ${stage.sec} · ${stage.name.toUpperCase()}` };
    }
  }

  // A folded stage that is not released and is on screen (4.6, 4.7, 4.8): the bracket names it, over its one station.
  const shown = STAGES.find((stage) => !stage.released && `stage-${stage.sec}` === view);
  const at = shown ? stations.findIndex((s) => s.id === view) : -1;
  if (shown && at >= 0) bracket = { from: at, to: at, label: `STAGE ${shown.sec} · ${shown.short.toUpperCase()}`, preview: true };

  const reachedStatuses: StationStatus[] = ['done', 'running', 'waiting', 'failed'];
  return {
    stations,
    bracket,
    loop: loopOf(stations, detail, quantum),
    reached: stations.reduce((last, s, i) => (reachedStatuses.includes(s.status) ? i : last), -1),
    released: stations.reduce((last, s, i) => (s.status === 'locked' ? last : i), -1),
  };
}

/** The arc over steps 5-7, labelled with the revisions the loop went through. */
function loopOf(stations: Station[], detail: RunDetail | null, quantum: QuantumStatus | null): TrackModel['loop'] {
  // Stage 4.5: the selection loops back to a new round's review with the reviewer's feedback.
  const review = stations.findIndex((s) => s.id === QUANTUM_SUBSTEPS[0].view);
  const candidates = stations.findIndex((s) => s.id === QUANTUM_SUBSTEPS.at(-1)!.view);
  if (review >= 0 && candidates >= 0) {
    const round = quantumProgress(detail, quantum).round;
    return { from: review, to: candidates, label: round > 1 ? `↻ feedback · round ${round}` : '↻ feedback loop' };
  }
  const from = stations.findIndex((s) => s.id === '5-interactions');
  const to = stations.findIndex((s) => s.id === '7-restructure');
  if (from < 0 || to < 0) return null;
  const revs = detail ? revisionsOf(detail, '5-interactions') : [];
  return { from, to, label: revs.length > 1 ? `↻ rev ${revs.join(' → ')}` : '↻ loop' };
}
