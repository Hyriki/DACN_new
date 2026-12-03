// The Quantum handoff of stage 4.5 and Quantum Studio's receipt for it, as the run detail carries it.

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
  /** Parts of the receipt's count that were not readable and were left out (src/pipeline/quantum-handoff.ts readQuantumCount). */
  dropped?: string[];
  proposals: { llm_count: number; guarded_count: number; guard_reason: string; rationale: string; checks: string[];
    criteria: { rule_id: string; assessment: string; evidence_ids: string[] }[] }[];
  options: { option: 'A' | 'B' | 'C'; k: number; id: string; groups: string[][]; group_names?: string[][]; score: number;
    vector: QuantumOption['vector']; sources: string[]; guard_ok?: boolean; tradeoff: string; llm_rationale?: string | null }[];
  selection?: { option: 'A' | 'B' | 'C' | null; modified: boolean; groups: string[][]; k: number; score: number;
    vector: QuantumOption['vector']; guard_status: 'PASSED' | 'PASSED_WITH_WARNINGS'; guard_warnings: string[]; actor: string;
    rationale: string; recorded_at: string; state: 'CONFIRMED' | 'STALE';
    recheck_status?: 'PASSED' | 'PASSED_WITH_WARNINGS' | 'BLOCKED'; recheck_findings?: string[] };
}
