// What src/server/app.ts returns about cases and runs. The server hands out what the pipeline
// stored, so screens read every field defensively. The records of the steps are in records.ts;
// runs, the 4.4 review, the 4.5 Quantum handoff and 4.6 style are in types/, all re-exported from here.

import type { Answer, Issue } from './records';
import type { QuantumStatus } from './types/quantum';
import type { LlmReviewArtifact } from './types/review';
import type { Finding, Job, Model, RunBrief, RunSummary, Review } from './types/run';

export * from './records';
export * from './types/quantum';
export * from './types/review';
export * from './types/run';
export * from './types/style';

/** Everything one run screen reads. */
export interface RunDetail extends RunBrief {
  summary: RunSummary | null;
  issues: Issue[];
  answers: Answer[] | null;
  model: Model | null;
  hasSvg: boolean;
  findings: { step: string; findings: Finding[] }[];
  package: { revision: number; rendered: boolean; stopped: string; openIssueIds: string[] } | null;
  reviews: Review[];
  /** Advisory model output for the exact current revision; never a Human Review decision. */
  llmReview: LlmReviewArtifact | null;
  /** The Quantum handoff of this run and Quantum Studio's receipt; null before anything was sent. */
  quantum?: QuantumStatus | null;
  log: string;
  job: Job | null;
}
