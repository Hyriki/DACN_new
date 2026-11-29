import type { StepKey } from './steps';

// The seven stages of the whole journey, from an input to the deployment diagram (report Figure
// 4.1, Table 4.1). Releasing a stage: set `released` and list its `steps`; the track follows.

export interface StageMeta {
  sec: string;
  name: string;
  short: string;
  released: boolean;
  steps: StepKey[];
  /** The diagram the stage hands over, when it draws one. */
  diagram: string | null;
  input: string;
  output: string;
}

export const STAGES: StageMeta[] = [
  { sec: '4.2', name: 'Requirement analysis & clarification', short: 'Analysis', released: true, steps: ['0-input', '1-clarify'], diagram: null,
    input: 'Structured requirements and stakeholder answers', output: 'Analysed requirements, clarification records, open issues' },
  { sec: '4.3', name: 'Initial component model', short: 'Component model', released: true, steps: ['2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review'], diagram: 'Initial component',
    input: 'Analysed requirements, workflows, business rules', output: 'Initial component model and diagram, linked to requirements' },
  { sec: '4.4', name: 'Knowledge retrieval & component refinement', short: 'Refinement', released: false, steps: [], diagram: 'Refined component',
    input: 'Initial model, requirements, retrieved design knowledge', output: 'Refined component model and diagram, with the reasons for each change' },
  { sec: '4.5', name: 'Quantum identification & profiling', short: 'Quantum', released: false, steps: [], diagram: null,
    input: 'Refined model, dependency evidence, quality requirements, constraints', output: 'Candidate quantum boundaries and profiles' },
  { sec: '4.6', name: 'Architectural style recommendation', short: 'Style', released: false, steps: [], diagram: null,
    input: 'Quantum profiles and relevant architectural knowledge', output: 'Proposed style per quantum, with rationale and trade-offs' },
  { sec: '4.7', name: 'System-wide architecture integration', short: 'Integration', released: false, steps: [], diagram: 'System architecture',
    input: 'Relations between quanta, proposed styles, system-wide requirements', output: 'Architectural proposal, verification results, unresolved issues' },
  { sec: '4.8', name: 'Deployment model & diagram', short: 'Deployment', released: false, steps: [], diagram: 'Deployment diagram',
    input: 'Architectural proposal, component model, deployment constraints', output: 'Deployment model and diagram, linked to the logical design' },
];

export const stageOf = (sec: string) => STAGES.find((s) => s.sec === sec);
