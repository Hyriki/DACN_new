import type { CharacteristicsOutput, InteractionsOutput, MappingOutput, Model, RestructureOutput, RunDetail, SystemInput } from '../../api/types';

export const QUANTUM_HANDOFF_FORMAT = 'dacn-quantum-handoff';
export const QUANTUM_HANDOFF_VERSION = '1.0';

export interface QuantumHandoffArtifacts {
  input: SystemInput;
  workflows: unknown;
  model: Model;
  mapping: MappingOutput;
  interactions: InteractionsOutput;
  characteristics: CharacteristicsOutput;
}

export interface QuantumHandoffSource {
  caseId: string;
  runId: string;
  inferenceStatus: string;
  reviewDecision: 'accept' | 'reject' | null;
  reviewComment: string | null;
  exportedAt: string;
}

export type RunArtifactLoader = <T>(path: string) => Promise<T | null>;

/** Package existing DACN artefacts without relabelling cached/gold output as fresh model output. */
export function buildQuantumHandoff(artifacts: QuantumHandoffArtifacts, source: QuantumHandoffSource) {
  const fresh = source.inferenceStatus === 'FRESH_LLM_RUN';
  const runOrigin = fresh ? 'LLM_PROPOSAL' : 'CACHE_OR_PREPARED_FIXTURE_ORIGIN_UNRESOLVED';
  return {
    format: QUANTUM_HANDOFF_FORMAT,
    schema_version: QUANTUM_HANDOFF_VERSION,
    source: {
      repository: 'https://github.com/XuanSang2005/DACN_new',
      repository_commit: 'd6ab072bc80a23bb9b575ba1b930ca3d0965bbba',
      case_id: source.caseId,
      run_id: source.runId,
      model_revision: artifacts.model.revision,
      run_model_origin: runOrigin,
      inference_status: source.inferenceStatus,
      review_decision: source.reviewDecision,
      review_comment: source.reviewComment,
      exported_at: source.exportedAt,
    },
    provenance: {
      requirements: 'SOURCE_REQUIREMENT',
      workflows: runOrigin,
      components: runOrigin,
      mapping: runOrigin,
      interactions: runOrigin,
      characteristics: runOrigin,
      handoff: 'DETERMINISTIC_TRANSFORMATION',
      review_decision: source.reviewDecision ? 'HUMAN_DECISION' : 'NOT_RECORDED',
    },
    artifacts,
  } as const;
}

export function effectiveMapping(revision: number, initial: MappingOutput | null, restructure: RestructureOutput | null) {
  return revision === 0 ? initial : restructure?.mapping ?? null;
}

/** Collects only the displayed DACN revision, and requires its explicit human acceptance. */
export async function prepareQuantumHandoff(args: {
  detail: RunDetail;
  caseId: string;
  runId: string;
  input: SystemInput | null;
  load: RunArtifactLoader;
}) {
  const { detail, caseId, runId, input, load } = args;
  const model = detail.model;
  if (!model) throw new Error('DACN chưa tạo initial component model.');
  const review = [...detail.reviews].reverse().find((item) => item.revision === model.revision);
  if (!review || review.decision !== 'accept') {
    throw new Error('Hãy hoàn tất Human Review và chấp nhận đúng revision trong DACN trước khi chuyển sang Quantum.');
  }
  const [sourceInput, workflows, initialMapping, restructure, interactions, characteristics] = await Promise.all([
    input ? Promise.resolve(input) : load<SystemInput>('0-input/output.json'),
    load<unknown>('2-workflows/output.json'),
    load<MappingOutput>('4-mapping/output.json'),
    model.revision > 0 ? load<RestructureOutput>(`7-restructure/rev-${model.revision - 1}/output.json`) : Promise.resolve(null),
    load<InteractionsOutput>(`5-interactions/rev-${model.revision}/output.json`),
    load<CharacteristicsOutput>(`6-characteristics/rev-${model.revision}/output.json`),
  ]);
  const mapping = effectiveMapping(model.revision, initialMapping, restructure);
  if (!sourceInput || !workflows || !mapping || !interactions || !characteristics) {
    throw new Error('Run chưa có đủ requirements, workflows, mapping, interactions và characteristics. Hoàn tất pipeline DACN rồi thử lại.');
  }
  return buildQuantumHandoff({ input: sourceInput, workflows, model, mapping, interactions, characteristics }, {
    caseId,
    runId,
    inferenceStatus: detail.summary?.useCache === false ? 'FRESH_LLM_RUN' :
      detail.summary?.useCache === true ? 'CACHE_REPLAY_POSSIBLE' : 'NOT_RECORDED',
    reviewDecision: review.decision,
    reviewComment: review.comment,
    exportedAt: new Date().toISOString(),
  });
}

export function downloadQuantumHandoff(handoff: unknown, caseId: string, runId: string) {
  const blob = new Blob([JSON.stringify(handoff, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${caseId}-${runId}-quantum-handoff.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
