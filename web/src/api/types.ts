// What src/server/app.ts returns about cases and runs. The server hands out what the pipeline
// stored, so screens read every field defensively. The records of the steps are in records.ts.

import type { Answer, Component, Issue, Relationship } from './records';

export * from './records';

export type RunState = 'running' | 'awaiting_answers' | 'done' | 'failed' | 'interrupted';
export type Severity = 'blocking' | 'warning' | 'info';

export interface Job {
  caseName: string;
  runId: string;
  phase: 'clarify' | 'build';
  startedAt: string;
}
/** `owned` false: a shared example case, not the user's own. Absent from older servers. */
export interface CaseBrief { name: string; title: string; requirements: number; runs: number; owned?: boolean }

/** The signed-in user (/api/auth/me). */
export interface User { id: string; email: string | null; name: string; avatarUrl: string | null }
/** The ways to sign in the server offers (/api/auth/providers). */
export interface Providers { password: boolean; github: boolean }
export interface RunBrief {
  run: string;
  state: RunState;
  phase: string;
  startedAt: string | null;
  revision: number | null;
  stopped: string | null;
  decision: 'accept' | 'reject' | null;
}

/** A run on the history screen: its list line plus when it ended, what it cost and what it produced. */
export interface RunHistory extends RunBrief {
  finishedAt: string | null;
  /** false: every LLM call was new; true: cached responses were replayed; null: not recorded. */
  useCache: boolean | null;
  /** The model step 1 called; null when the run has no step 1 request. */
  llmModel: string | null;
  cost: { calls: number; tokens: number; ms: number };
  /** Null until the run has a model. */
  result: { components: number; relationships: number; openQuestions: number; assumed: number } | null;
}

export interface Row {
  step: string;
  ok: boolean;
  summary: string;
  calls: number;
  findings: string;
  prompt: number;
  completion: number;
  reasoning: number | null;
  ms: number;
}
export interface Finding {
  ruleId: string;
  severity: Severity;
  path: string;
  message: string;
  recordId?: string;
}

export interface OpenQuestion {
  id: string;
  requirementIds: string[];
  question: string;
  /** The recommended option the pipeline went on with, not confirmed by the Solution Architect; null or absent when nothing was assumed. */
  assumedAnswer?: string | null;
  neededBy: string;
  componentIds: string[];
  responsibilityIds: string[];
  relationshipIds: string[];
}
/** openQuestions is absent from runs made before it was written. */
export interface Model {
  revision: number;
  stopped: string;
  openIssueIds: string[];
  openQuestions?: OpenQuestion[];
  components: Component[];
  relationships: Relationship[];
}
export interface Review {
  id: string;
  revision: number;
  decision: 'accept' | 'reject';
  comment: string | null;
  reviewedAt: string;
  stopped: string;
  openIssueIds: string[];
}

/** The progress of a run, rewritten by run-case after every step. */
export interface RunSummary {
  phase?: string;
  status?: string;
  useCache?: boolean;
  rows: Row[];
  loop: { stopped: string; revision: number; openIssueIds: string[] } | null;
}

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
  log: string;
  job: Job | null;
}
