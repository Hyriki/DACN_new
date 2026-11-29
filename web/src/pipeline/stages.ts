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
    input: 'Structured requirements và câu trả lời của stakeholder', output: 'Requirement đã phân tích, clarification record, issue còn mở' },
  { sec: '4.3', name: 'Initial component model', short: 'Component model', released: true, steps: ['2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review'], diagram: 'Initial component',
    input: 'Requirement đã phân tích, workflows, business rules', output: 'Initial component model và diagram, có link về requirement' },
  { sec: '4.4', name: 'Knowledge retrieval & component refinement', short: 'Refinement', released: false, steps: [], diagram: 'Refined component',
    input: 'Initial model, requirements, design knowledge được truy xuất', output: 'Refined component model và diagram, kèm lý do thay đổi' },
  { sec: '4.5', name: 'Quantum identification & profiling', short: 'Quantum', released: false, steps: [], diagram: null,
    input: 'Refined model, dependency evidence, quality requirements, constraints', output: 'Candidate quantum boundaries và profile' },
  { sec: '4.6', name: 'Architectural style recommendation', short: 'Style', released: false, steps: [], diagram: null,
    input: 'Quantum profile và architectural knowledge liên quan', output: 'Style đề xuất cho từng quantum, kèm rationale và trade-off' },
  { sec: '4.7', name: 'System-wide architecture integration', short: 'Integration', released: false, steps: [], diagram: 'System architecture',
    input: 'Quan hệ giữa các quantum, style đề xuất, system-wide requirements', output: 'Architectural proposal, kết quả kiểm tra và issue chưa giải quyết' },
  { sec: '4.8', name: 'Deployment model & diagram', short: 'Deployment', released: false, steps: [], diagram: 'Deployment diagram',
    input: 'Architectural proposal, component model, deployment constraints', output: 'Deployment model và diagram, có link về logical design' },
];

export const stageOf = (sec: string) => STAGES.find((s) => s.sec === sec);
