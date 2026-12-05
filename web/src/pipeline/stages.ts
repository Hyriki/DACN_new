import type { StepKey } from './steps';

// The seven stages of the whole journey, from an input to the deployment diagram (report Figure
// 4.1, Table 4.1). Releasing a stage: set `released` and list its `steps`; the track follows.

export interface StageMeta {
  sec: string;
  name: string;
  short: string;
  released: boolean;
  /** Not released, but its screens already work: reachable, drawn with the lock and 'preview'. */
  integrated?: boolean;
  steps: StepKey[];
  /** The diagram the stage hands over, when it draws one. */
  diagram: string | null;
  input: string;
  output: string;
}

/** Stage 4.4 in two steps, shown one at a time: the advisory model check, then the human decision. */
export const REFINEMENT_SUBSTEPS = [
  { key: 'llm', view: 'stage-4.4-llm', mark: '1', name: 'LLM review', title: 'Check the model with the local LLM' },
  { key: 'decision', view: 'stage-4.4-decision', mark: '2', name: 'Human review', title: 'Accept or reject this revision' },
] as const;
export type RefinementSubstepKey = (typeof REFINEMENT_SUBSTEPS)[number]['key'];

/** Stage 4.5 in two steps per round, shown one at a time: the round's review (steps 2–5), then the candidates and the selection (step 6). */
export const QUANTUM_SUBSTEPS = [
  { key: 'review', view: 'stage-4.5-review', mark: '1', name: 'Review', title: 'Review the round: modes, characteristics, stores' },
  { key: 'candidates', view: 'stage-4.5-candidates', mark: '2', name: 'Candidates', title: 'Compare candidates and confirm the quanta' },
] as const;
export type QuantumSubstep = (typeof QUANTUM_SUBSTEPS)[number];
export type QuantumSubstepKey = QuantumSubstep['key'];

export const STAGES: StageMeta[] = [
  { sec: '4.2', name: 'Requirement analysis & clarification', short: 'Analysis', released: true, steps: ['0-input', '1-clarify'], diagram: null,
    input: 'Structured requirements and stakeholder answers', output: 'Analysed requirements, clarification records, open issues' },
  { sec: '4.3', name: 'Initial component model', short: 'Component model', released: true, steps: ['2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review'], diagram: 'Initial component',
    input: 'Analysed requirements, workflows, business rules', output: 'Initial component model and diagram, linked to requirements' },
  { sec: '4.4', name: 'Component refinement & human review', short: 'Refinement', released: false, integrated: true, steps: [], diagram: 'Refined component',
    input: 'DACN model, requirement mappings and the recorded revision loop', output: 'Reviewed component model, revision history and explicit human decision' },
  { sec: '4.5', name: 'Quantum identification & profiling', short: 'Quantum', released: false, integrated: true, steps: [], diagram: null,
    input: 'The accepted revision: components, dependencies with their modes, data policies and characteristics', output: 'Reviewed rounds, quantum candidates with trade-offs, and the confirmed quantum selection' },
  { sec: '4.6', name: 'Architectural style recommendation', short: 'Style', released: false, integrated: true, steps: [], diagram: null,
    input: 'Quantum profiles and relevant architectural knowledge', output: 'Proposed style per quantum, with rationale and trade-offs' },
  { sec: '4.7', name: 'System-wide architecture integration', short: 'Integration', released: false, integrated: true, steps: [], diagram: 'System architecture',
    input: 'Relations between quanta, proposed styles, system-wide requirements', output: 'Architectural proposal, verification results, unresolved issues' },
  { sec: '4.8', name: 'Deployment model & diagram', short: 'Deployment', released: false, integrated: true, steps: [], diagram: 'Deployment diagram',
    input: 'Stage 4.7 quanta and connectors, the accepted model, deployment constraints and parked questions', output: 'Sourced deployment facts, deployment model and diagram, checks and the human decision' },
];

export const stageOf = (sec: string) => STAGES.find((s) => s.sec === sec);
