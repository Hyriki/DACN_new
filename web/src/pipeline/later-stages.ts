import type { DeploymentStatus, IntegrationStatus, RunDetail } from '../api/types';
import type { QuantumProgress } from './quantum';
import type { StationStatus, SubTone } from './track';

// Where the current revision stands in stages 4.7 and 4.8, for their folded stations: GET .../integration and
// GET .../deployment (run/stage-status.ts fetches them), which the run detail does not carry. Before either has
// answered, the station says what the stage waits for; afterwards it says not computed, computed (a decision is
// due), STALE, approved (provisional or not) or rejected.

export type StageLine = [status: StationStatus, sub: string, tone: SubTone];

/** A status about the revision on screen; one of an older revision (or none) counts as not loaded. */
export function forRevision<T extends { revision: number | null }>(detail: RunDetail | null, status: T | null | undefined): T | null {
  const revision = detail?.model?.revision;
  return status && revision !== undefined && status.revision === revision ? status : null;
}

interface Decided { decision: 'HUMAN_APPROVED' | 'HUMAN_REJECTED'; provisional: boolean; current: boolean }

/** The latest decision on the current result, as a station line; null when none was made on it. */
function decisionLine(decisions: Decided[]): StageLine | null {
  const latest = decisions.filter((d) => d.current).at(-1);
  if (!latest) return null;
  if (latest.decision === 'HUMAN_REJECTED') return ['failed', 'rejected', 'bad'];
  return latest.provisional ? ['done', 'approved (provisional)', 'wait'] : ['done', 'approved', 'accent'];
}

const STALE: StageLine = ['waiting', 'STALE · compute again', 'wait'];
const DECIDE: StageLine = ['waiting', 'computed · decide', 'wait'];

/** Stage 4.7 on an accepted revision. */
export function integrationLine(p: QuantumProgress, status: IntegrationStatus | null): StageLine {
  if (!status?.accepted) return p.selection === 'CURRENT' ? ['available', 'quanta confirmed · integrate', 'accent'] : ['idle', 'confirm quanta in 4.5 first', 'wait'];
  if (!status.output) return status.readiness.selectionId ? ['available', 'not computed', 'accent'] : ['idle', 'confirm quanta in 4.5 first', 'wait'];
  if (status.stale) return STALE;
  return decisionLine(status.decisions) ?? DECIDE;
}

/** Stage 4.8 on an accepted revision. */
export function deploymentLine(status: DeploymentStatus | null): StageLine {
  if (!status?.accepted) return ['available', 'after 4.7 · facts + placement', 'accent'];
  if (status.computedAt === null) return status.integration.computed ? ['available', 'not computed', 'accent'] : ['idle', 'compute 4.7 first', 'wait'];
  if (status.stale) return STALE;
  // The model was derived from a 4.7 result whose own input changed since: its decision rests on an old 4.7.
  if (status.integration.stale) return ['waiting', 'STALE · 4.7 changed', 'wait'];
  return decisionLine(status.decisions) ?? DECIDE;
}
