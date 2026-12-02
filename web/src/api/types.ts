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
  /** The recommended option the pipeline went on with, not confirmed by the BA; null or absent when nothing was assumed. */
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

export interface ReviewGateIssue {
  code: string;
  level: 'hard' | 'soft';
  findingIndex: number | null;
  message: string;
}

export interface ReviewGuardFlag {
  code: string;
  severity: 'block' | 'warn' | 'info';
  message: string;
  recordIds: string[];
}

export interface ReviewInputGuard {
  flags: ReviewGuardFlag[];
  approxTokens: number;
  budgetTokens: number;
  compaction: string;
}

export interface LlmReviewIteration {
  index: number;
  status: 'PROPOSED' | 'UNAVAILABLE' | 'INVALID_OUTPUT';
  issues: ReviewGateIssue[];
  score: number | null;
  findings: number;
  attempts: number;
  latencyMs: number;
}

/** src/pipeline/llm-review.ts: an advisory loop of local model calls, checked by code. */
export interface LlmReviewArtifact {
  schemaVersion: '1.0.0' | '1.1.0';
  status: 'PROPOSED' | 'UNAVAILABLE' | 'INVALID_OUTPUT';
  caseId: string;
  runId: string;
  revision: number;
  callId: string;
  createdAt: string;
  provenance: 'LLM_PROPOSAL' | 'NONE';
  model: string | null;
  recommendation: 'no_issue_identified' | 'revision_recommended' | 'insufficient_evidence' | null;
  summary: string | null;
  findings: {
    category: string;
    severity: 'high' | 'medium' | 'low';
    summary: string;
    rationale: string;
    affectedRecordIds: string[];
    citedSourceIds: string[];
    suggestedAction: string;
  }[];
  sourceAudit: {
    unknownSourceIds: string[];
    duplicateSourceIds: string[];
    unknownRecordIds: string[];
    droppedReferences?: { findingIndex: number; sourceIds: string[]; recordIds: string[] }[];
    entailment: 'NOT_MEASURED';
  };
  call: { attempts: number; latencyMs: number; cached: boolean; usage: Record<string, number | null> } | null;
  providerFindings: Finding[];
  /** Absent on 1.0.0 artefacts recorded before the loop existed. */
  loop?: {
    maxIterations: number;
    iterations: LlmReviewIteration[];
    selectedIteration: number | null;
    stopReason: 'converged' | 'no_progress' | 'max_iterations' | 'unavailable' | 'context_budget';
    gate: 'PASSED' | 'PASSED_WITH_WARNINGS' | 'FAILED' | 'NOT_RUN';
    remainingIssues: ReviewGateIssue[];
  };
  inputGuard?: ReviewInputGuard;
  prechecks?: { code: string; recordIds: string[]; message: string }[];
  humanDecision: null;
}

export type QuantumStage = 'IMPORTED' | 'REVIEWED' | 'OPTIMIZED' | 'REJECTED' | 'ROUND_STARTED';

/** src/pipeline/quantum-handoff.ts: the latest package of the run and what Quantum Studio reported for it. */
export interface QuantumStatus {
  handoff: { handoffId: string; revision: number; reviewId: string; packageSha256: string; bytes: number; sentAt: string; artefactPath: string } | null;
  receipt: {
    handoff_id: string;
    package_sha256?: string | null;
    stage: QuantumStage;
    /** Quantum review round; step 6 loops back to step 2 with the reviewer's feedback. */
    round?: number | null;
    updated_at: string;
    events: { stage: QuantumStage; at: string; reason?: string | null; actor?: string; round?: number | null }[];
    reason?: string;
    review?: { actor: string; decision: string; recorded_at: string; approved_quality_count?: number; deferred_quality_count?: number } | null;
    optimizer?: {
      candidates: number; feasible_found?: number | null; pareto?: number | null; recommended_candidate?: string | null;
      search_status?: string | null; backend?: string | null; groups?: string[][] | null;
      round?: number; leader_origin?: 'SOLVER' | 'LLM' | 'BOTH'; llm_valid?: number; llm_agrees_with_leader?: boolean; cross_quantum_sync?: string[];
      options?: QuantumOption[]; tied_with_leader?: number; quantum_count?: QuantumCount;
    } | null;
  } | null;
  receiptError: string | null;
  shaMatches: boolean | null;
}

/** One candidate grouping that Quantum Studio returns for the package (receipt `optimizer.options`). */
export interface QuantumOption {
  rank: number; id: string; origin: 'SOLVER' | 'LLM' | 'BOTH'; pareto: boolean;
  groups: string[][]; group_names?: string[][]; score: number;
  vector: { sync_cross: number; data_split: number; async_shared: number; characteristic_spread: number; characteristic_mix: number };
  rationale?: string | null; tradeoff?: string | null;
}

/** Studio step 6a: LLM count proposals (Chapter 4 rules) → guard → three options → the reviewer's guarded choice. */
export interface QuantumCount {
  model?: string;
  proposals: { llm_count: number; guarded_count: number; guard_reason: string; rationale: string; checks: string[];
    criteria: { rule_id: string; assessment: string; evidence_ids: string[] }[] }[];
  options: { option: 'A' | 'B' | 'C'; k: number; id: string; groups: string[][]; group_names?: string[][]; score: number;
    vector: QuantumOption['vector']; sources: string[]; guard_ok?: boolean; tradeoff: string; llm_rationale?: string | null }[];
  selection?: { option: 'A' | 'B' | 'C' | null; modified: boolean; groups: string[][]; k: number; score: number;
    vector: QuantumOption['vector']; guard_status: 'PASSED' | 'PASSED_WITH_WARNINGS'; guard_warnings: string[]; actor: string;
    rationale: string; recorded_at: string; state: 'CONFIRMED' | 'STALE';
    recheck_status?: 'PASSED' | 'PASSED_WITH_WARNINGS' | 'BLOCKED'; recheck_findings?: string[] };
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
  /** Advisory model output for the exact current revision; never a Human Review decision. */
  llmReview: LlmReviewArtifact | null;
  /** The Quantum handoff of this run and Quantum Studio's receipt; null before anything was sent. */
  quantum?: QuantumStatus | null;
  log: string;
  job: Job | null;
}
