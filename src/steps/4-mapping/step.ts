import { join } from 'node:path';
import type { AnsweredClarification } from '../../contracts/clarification.js';
import type { ComponentsOutput } from '../../contracts/components.js';
import type { Finding } from '../../contracts/finding.js';
import type { SystemInput } from '../../contracts/input.js';
import type { CoverageSummary, MappingOutput, MappingRecord } from '../../contracts/mapping.js';
import type { WorkflowAnalysis } from '../../contracts/workflows.js';
import { writeArtefact } from '../../core/artefacts.js';
import type { ReasoningEffort } from '../../llm/config.js';
import { callStructured, type StructuredCall, type StructuredResult, type Usage } from '../../llm/structured.js';
import { buildMappingsSchema, buildTargetTable, type LlmMapping, type TargetTable, targetKey } from './contract.js';
import { normalizeMappings } from './normalize.js';
import { buildMappingsMessages } from './prompt.js';
import { checkMappings, emptyInput, emptyResult, notAList, type StepFinding, unmapped, unusedResponsibility } from './rules.js';

const STEP = '4-mapping';
const DEFAULT_BATCH_SIZE = 20;

export interface MappingOptions {
  /** Questions the Solution Architect has already answered. */
  answered?: readonly AnsweredClarification[];
  /** Answers the pipeline assumed for questions the Solution Architect has not answered (pipeline/answers.ts); never the Solution Architect's. */
  assumed?: readonly AnsweredClarification[];
  /** Where this step's artefacts go; every call gets its own sub-directory. */
  artefactDir: string;
  /** Distinguishes repeated runs of the same prompt in the cache. */
  sample?: number;
  reasoningEffort?: ReasoningEffort;
  /** Passed to the wrapper; false forces new calls (measurements). */
  useCache?: boolean;
  /** Requirements per call; a requirement and its acceptance criteria stay together. Default 20. */
  batchSize?: number;
}

/** Test seam only. */
export interface MappingDeps {
  callStructured: typeof callStructured;
}

export interface MappingResult {
  /** False when some finding is blocking. */
  ok: boolean;
  output: MappingOutput;
  findings: Finding[];
  /** Summed over all calls. */
  usage: Usage;
  /** Summed over all calls. */
  latencyMs: number;
  /** Number of callStructured calls made. */
  calls: number;
}

const addNullable = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

function addUsage(a: Usage, b: Usage): Usage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    completionTokens: a.completionTokens + b.completionTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    reasoningTokens: addNullable(a.reasoningTokens, b.reasoningTokens),
    cachedTokens: addNullable(a.cachedTokens, b.cachedTokens),
  };
}

/** Everything derived from the kept records: target refs, owners, unmapped targets and the coverage counts. */
function deriveOutput(kept: readonly LlmMapping[], table: TargetTable, components: ComponentsOutput): MappingOutput {
  const owner = new Map<string, string>();
  for (const c of components.components) for (const r of c.responsibilities) if (!owner.has(r.id)) owner.set(r.id, c.id);
  const mappings: MappingRecord[] = kept.map((m, index) => ({
    id: `M${index + 1}`,
    target: table.refs.get(m.target)!,
    status: m.status,
    primaryResponsibilityIds: m.primaryResponsibilityIds,
    supportingResponsibilityIds: m.supportingResponsibilityIds,
    componentIds: [...new Set([...m.primaryResponsibilityIds, ...m.supportingResponsibilityIds].flatMap((id) => (owner.has(id) ? [owner.get(id)!] : [])))],
    uncovered: m.uncovered,
  }));
  const mapped = new Set(kept.map((m) => m.target));
  const count = (status: MappingRecord['status']) => mappings.filter((m) => m.status === status).length;
  const criterion = (m: MappingRecord) => m.target.criterionIndex !== null;
  const coverage: CoverageSummary = {
    targets: table.keys.length,
    mapped: mappings.length,
    unmapped: table.keys.length - mappings.length,
    covered: count('covered'),
    partial: count('partial'),
    notCovered: count('not_covered'),
    systemWide: count('system_wide'),
    unknown: count('unknown'),
    criterionTargets: table.keys.filter((k) => table.refs.get(k)!.criterionIndex !== null).length,
    criterionCovered: mappings.filter((m) => criterion(m) && m.status === 'covered').length,
  };
  return { mappings, unmapped: table.keys.filter((k) => !mapped.has(k)).map((k) => table.refs.get(k)!), coverage };
}

/**
 * Step 4 (report 4.3.3): batched calls judge which step 3 responsibilities carry
 * each requirement and acceptance criterion. Code assigns ids, checks every
 * reference per record and derives componentIds, the unmapped targets and the
 * coverage counts. Does not mutate its arguments.
 */
export async function mapRequirements(
  input: SystemInput,
  analysis: WorkflowAnalysis,
  components: ComponentsOutput,
  options: MappingOptions,
  deps: Partial<MappingDeps> = {},
): Promise<MappingResult> {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error(`batchSize must be a positive integer, got ${batchSize}`);
  const { artefactDir } = options;
  const answered = options.answered ?? [];
  const assumed = options.assumed ?? [];
  const answers = { answered, assumed };
  const table = buildTargetTable(input);
  const responsibilityIds = components.components.flatMap((c) => c.responsibilities.map((r) => r.id));
  writeArtefact(artefactDir, 'input.json', { input, answered, assumed, analysis, components });

  const call = deps.callStructured ?? callStructured;
  let usage: Usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0, reasoningTokens: null, cachedTokens: null };
  let latencyMs = 0;
  let calls = 0;
  async function ask(name: string, schema: StructuredCall['schema'], messages: StructuredCall['messages']): Promise<StructuredResult> {
    const response = await call({
      step: STEP,
      name,
      schema,
      messages,
      artefactDir: join(artefactDir, name),
      ...(options.sample === undefined ? {} : { sample: options.sample }),
      ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }),
      ...(options.useCache === undefined ? {} : { useCache: options.useCache }),
    });
    calls++;
    usage = addUsage(usage, response.usage);
    latencyMs += response.latencyMs;
    return response;
  }

  const findings: Finding[] = [];
  const idByRecord = new Map<string, string>();
  const attach = (list: StepFinding[]) => {
    for (const { record, ...rest } of list) {
      const recordId = record === null ? undefined : idByRecord.get(record);
      findings.push(recordId === undefined ? rest : { ...rest, recordId });
    }
  };

  const normalized: unknown[] = [];
  const kept: LlmMapping[] = [];
  const keptTargets = new Set<string>();
  const asked: string[] = [];
  let stopped = false;

  if (responsibilityIds.length === 0) {
    attach([emptyInput()]);
    stopped = true;
  } else {
    const requirements = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints];
    for (let start = 0, n = 1; start < requirements.length; start += batchSize, n++) {
      const batch = requirements.slice(start, start + batchSize).flatMap((r) => [targetKey(r.id, null), ...r.acceptance_criteria.map((_, i) => targetKey(r.id, i))]);
      const response = await ask(`mappings-${n}`, buildMappingsSchema(batch, responsibilityIds), buildMappingsMessages(input, answers, analysis, components, batch));
      findings.push(...response.findings);
      if (!response.ok) {
        stopped = true;
        break;
      }
      const records = normalizeMappings(response.data, { targetKeys: table.keys, responsibilityIds });
      if (records === null) {
        attach([notAList()]);
        stopped = true;
        break;
      }
      const checked = checkMappings(records, { offset: normalized.length, targetKeys: new Set(table.keys), responsibilityIds: new Set(responsibilityIds), keptTargets });
      normalized.push(...records);
      for (const { index, record } of checked.kept) {
        kept.push(record);
        idByRecord.set(`/mappings/${index}`, `M${kept.length}`);
      }
      attach(checked.findings);
      asked.push(...batch);
    }
    attach(asked.filter((key) => !keptTargets.has(key)).map(unmapped));
    if (!stopped) {
      const listed = new Set(kept.flatMap((m) => [...m.primaryResponsibilityIds, ...m.supportingResponsibilityIds]));
      attach(components.components.filter((c) => c.kind === 'component').flatMap((c) => c.responsibilities.filter((r) => !listed.has(r.id)).map((r) => unusedResponsibility(r.id))));
      if (kept.length === 0) attach([emptyResult()]);
    }
  }

  const output = deriveOutput(kept, table, components);
  writeArtefact(artefactDir, 'normalized.json', { mappings: normalized });
  writeArtefact(artefactDir, 'output.json', { ...output, calls });
  writeArtefact(artefactDir, 'findings.json', findings);
  return { ok: !findings.some((f) => f.severity === 'blocking'), output, findings, usage, latencyMs, calls };
}
