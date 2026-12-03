import type { RunDetail } from '../api/types';
import { quantumProgress, substepState, type SubstepState } from './quantum';
import { currentRefinementStep, refinementProgress, refinementState } from './refinement';
import type { QUANTUM_SUBSTEPS, REFINEMENT_SUBSTEPS, StageMeta } from './stages';
import type { Station, StationStatus, SubTone } from './track';
import type { ViewId } from './views';

// Stations of the stages that are not released (4.4-4.8): locked ones, and the previews of 4.4,
// 4.5 and 4.6, folded into one station (4.4 and 4.5 also spread into their steps). pipeline/track.ts puts them on the line.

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

/** Stage 4.5 folded: open once 4.4 accepted the revision, done when Quantum returned candidates. */
export function quantumStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail);
  const [status, sub, subTone]: [StationStatus, string, SubTone] = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : p.optimized ? ['done', 'Quantum candidates ready', 'accent']
    : ['available', quantumLine(detail), 'accent'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** Stage 4.6 folded: open once 4.4 accepted the revision. Its result lives on its own screen (GET .../style), not in the run detail. */
export function styleStageStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  const id = `stage-${stage.sec}` as ViewId;
  const p = quantumProgress(detail);
  const confirmed = p.sent && p.status?.receipt?.optimizer?.quantum_count?.selection?.state === 'CONFIRMED';
  const [status, sub, subTone]: [StationStatus, string, SubTone] = !p.hasModel ? ['idle', 'connected demo', 'muted']
    : p.rejectedInDacn ? ['failed', 'revise DACN first', 'bad']
    : !p.accepted ? ['idle', 'waiting for DACN review', 'wait']
    : ['available', confirmed ? 'quanta confirmed · compute' : 'group quanta by hand', 'accent'];
  return { id, view: id, mark: stage.sec, shape: 'stage', name: stage.short, sub, subTone, status, selected: view === id, preview: true };
}

/** The folded station of an integrated stage (stages.ts `integrated`). */
export function integratedStation(stage: StageMeta, detail: RunDetail | null, view: ViewId): Station {
  if (stage.sec === '4.4') return refinementStation(stage, detail, view);
  if (stage.sec === '4.5') return quantumStageStation(stage, detail, view);
  return styleStageStation(stage, detail, view);
}

function quantumLine(detail: RunDetail | null): string {
  const p = quantumProgress(detail);
  return p.reviewed ? 'reviewed in Quantum' : p.imported ? 'imported · review in Quantum' : p.sent ? 'sent · waiting for import' : 'handoff ready';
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

/** A step of stage 4.5 when it is in focus; the stage address selects the first. */
export function quantumStation(step: (typeof QUANTUM_SUBSTEPS)[number], index: number, detail: RunDetail | null, view: ViewId): Station {
  const selected = view === step.view || (view === 'stage-4.5' && index === 0);
  const { state, sub } = substepState(step.key, quantumProgress(detail));
  return { id: step.view, view: step.view, mark: step.mark, shape: 'step', name: step.name, sub, subTone: toneOf(state), status: state, selected };
}
