import type { QuantumStatus, RunDetail } from '../api/types';
import { deploymentLine, forRevision, integrationLine, type StageLine } from './later-stages';
import { currentQuantumStep, quantumLine, quantumProgress, substepState, type SubstepState } from './quantum';
import { currentRefinementStep, refinementProgress, refinementState } from './refinement';
import type { QUANTUM_SUBSTEPS, REFINEMENT_SUBSTEPS, StageMeta } from './stages';
import type { StageStatuses, Station, StationStatus, SubTone } from './track';
import type { ViewId } from './views';

// Stations of the stages that are not released (4.4-4.8): locked ones, and the previews of 4.4,
// 4.5, 4.6, 4.7 and 4.8, folded into one station (4.4 and 4.5 also spread into their steps). pipeline/track.ts puts them on the line.

const toneOf = (state: SubstepState): SubTone =>
  state === 'waiting' ? 'wait' : state === 'failed' ? 'bad' : state === 'available' || state === 'done' ? 'accent' : 'muted';

/** A stage that is not released: locked, with the diagram it will hand over when it draws one. */
export function lockedStation(stage: StageMeta, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const selected = view === id;
  return {
    id, view: id, mark: stage.sec, shape: 'stage', name: stage.short,
    sub: stage.diagram ? `◆ ${stage.diagram}` : 'not released', subTone: selected ? 'accent' : 'muted',
    status: 'locked', selected,
  };
}

/** Stage 4.4 folded: done only when the accepted revision also has a usable LLM review. */
export function refinementStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = refinementProgress(detail);
  const reviewed = p.llm?.status === 'PROPOSED';
  const [status, sub, subTone]: [StationStatus, string, SubTone] = p.revision === null ? ['idle', 'connected demo', 'muted']
    : p.decision === 'reject' ? ['failed', 'DACN review rejected', 'bad']
    : p.decision === 'accept' ? (reviewed ? ['done', 'reviewed · accepted', 'accent'] : ['available', 'accepted · no LLM review', 'wait'])
    : ['waiting', 'human review needed', 'wait'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** Stage 4.5 folded: open once 4.4 accepted the revision, done when its quantum selection is confirmed and CURRENT. */
export function quantumStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId, quantum: QuantumStatus | null): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const { state, sub } = quantumLine(quantumProgress(detail, quantum));
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone: toneOf(state), status: state, selected: view === id, preview: true };
}

/** Stage 4.6 folded: open once 4.4 accepted the revision. Its result lives on its own screen (GET .../style), not in the run detail. */
export function styleStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId, quantum: QuantumStatus | null): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail, quantum);
  const [status, sub, subTone]: [StationStatus, string, SubTone] = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : ['available', p.selection === 'CURRENT' ? 'quanta confirmed · compute' : 'group quanta by hand', 'accent'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** Stage 4.7 folded: open once 4.4 accepted the revision; GET .../integration says whether it is computed, decided or STALE. */
export function integrationStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId, statuses: StageStatuses): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail, statuses.quantum);
  const [status, sub, subTone]: StageLine = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : integrationLine(p, forRevision(detail, statuses.integration));
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** Stage 4.8 folded: open once 4.4 accepted the revision; GET .../deployment says whether 4.7 is computed and where 4.8 stands. */
export function deploymentStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId, statuses: StageStatuses): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail, statuses.quantum);
  const [status, sub, subTone]: StageLine = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : deploymentLine(forRevision(detail, statuses.deployment));
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** The folded station of an integrated stage (stages.ts `integrated`). */
export function integratedStation(stage: StageMeta, detail: RunDetail | null, view: ViewId, statuses: StageStatuses): Station {
  const quantum = statuses.quantum ?? null;
  if (stage.sec === '4.4') return refinementStation(stage, detail, view);
  if (stage.sec === '4.5') return quantumStageStation(stage, detail, view, quantum);
  if (stage.sec === '4.7') return integrationStageStation(stage, detail, view, statuses);
  if (stage.sec === '4.8') return deploymentStageStation(stage, detail, view, statuses);
  return styleStageStation(stage, detail, view, quantum);
}

/** A step of stage 4.4 when it is in focus. */
export function refinementStepStation(step: (typeof REFINEMENT_SUBSTEPS)[number], detail: RunDetail | null, view: ViewId): Station {
  const progress = refinementProgress(detail);
  const { state, sub } = refinementState(step.key, progress);
  return {
    id: step.view, view: step.view, mark: step.mark, shape: 'step', name: step.name, sub, status: state, subTone: toneOf(state),
    selected: view === step.view || (view === 'stage-4.4' && step.key === currentRefinementStep(progress)),
  };
}

/** A step of stage 4.5 when it is in focus; the stage address selects the step the round is on. */
export function quantumStation(step: (typeof QUANTUM_SUBSTEPS)[number], detail: RunDetail | null, view: ViewId, quantum: QuantumStatus | null): Station {
  const p = quantumProgress(detail, quantum);
  const selected = view === step.view || (view === 'stage-4.5' && step.key === currentQuantumStep(p));
  const { state, sub } = substepState(step.key, p);
  return { id: step.view, view: step.view, mark: step.mark, shape: 'step', name: step.name, sub, subTone: toneOf(state), status: state, selected };
}
