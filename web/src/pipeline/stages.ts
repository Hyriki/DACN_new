import type { StepKey } from './steps';

// The seven stages of the whole journey, from an input to the deployment diagram (report Figure
// 4.1, Table 4.1). Releasing a stage: set `released` and list its `steps`; the track follows.

export interface StageMeta {
  sec: string;
  name: string;
  short: string;
  released: boolean;
  /** Not released, but its screens already work (local DACN + Quantum demo): reachable, drawn with the lock and 'preview'. */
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

/** Quantum actions are separate UI stations; Quantum Studio owns their completion state. */
export const QUANTUM_SUBSTEPS = [
  { key: 'handoff', view: 'stage-4.5-handoff', mark: '1', name: 'Handoff', title: 'Send the accepted model to Quantum', anchor: '',
    source: 'The accepted DACN revision.', action: 'Send it; Quantum Studio below loads it.', output: 'Package in Quantum, SHA-256 on both sides.' },
  { key: 'mapping', view: 'stage-4.5-mapping', mark: '2', name: 'Mapping', title: 'Review mapping with LLM suggestions', anchor: '#dacn-review',
    source: 'Requirements and components.', action: 'Let the LLM suggest, then correct the mapping.', output: 'Reviewed requirement → component mapping.' },
  { key: 'interactions', view: 'stage-4.5-interactions', mark: '3', name: 'Interactions', title: 'Set SYNC / ASYNC', anchor: '#dacn-review',
    source: 'DACN dependencies.', action: 'Accept or change the LLM mode; a mode needs a cited requirement.', output: 'Interaction modes or UNKNOWN.' },
  { key: 'quality', view: 'stage-4.5-quality', mark: '4', name: 'Quality', title: 'Assign quality characteristics', anchor: '#dacn-review',
    source: 'DACN quality proposals.', action: 'Apply or defer each ISO 25010 mapping.', output: 'Quality allocations.' },
  { key: 'constraints', view: 'stage-4.5-constraints', mark: '5', name: 'Constraints', title: 'Check hard constraints', anchor: '#dacn-review',
    source: 'Reviewed decisions only.', action: 'Check the constraint count, then record the round.', output: 'Round review recorded.' },
  { key: 'candidates', view: 'stage-4.5-candidates', mark: '6', name: 'Candidates', title: 'Compare candidates · solver + LLM', anchor: '#dacn-candidates',
    source: 'The reviewed round.', action: 'Compare solver and LLM candidates; give feedback to loop back to step 2.', output: 'Leading candidate per round.' },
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
    input: 'DACN export accepted by a reviewer, with requirements, dependencies and quality proposals', output: 'Quantum candidates, trade-offs and review record in Quantum Studio' },
  { sec: '4.6', name: 'Architectural style recommendation', short: 'Style', released: false, integrated: true, steps: [], diagram: null,
    input: 'Quantum profiles and relevant architectural knowledge', output: 'Proposed style per quantum, with rationale and trade-offs' },
  { sec: '4.7', name: 'System-wide architecture integration', short: 'Integration', released: false, steps: [], diagram: 'System architecture',
    input: 'Relations between quanta, proposed styles, system-wide requirements', output: 'Architectural proposal, verification results, unresolved issues' },
  { sec: '4.8', name: 'Deployment model & diagram', short: 'Deployment', released: false, steps: [], diagram: 'Deployment diagram',
    input: 'Architectural proposal, component model, deployment constraints', output: 'Deployment model and diagram, linked to the logical design' },
];

export const stageOf = (sec: string) => STAGES.find((s) => s.sec === sec);
