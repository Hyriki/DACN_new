import { join } from 'node:path';
import type { BoundaryProposal, CharacteristicRecord, CharacteristicsOutput } from '../../contracts/characteristics.js';
import type { AnsweredClarification } from '../../contracts/clarification.js';
import type { ComponentsOutput } from '../../contracts/components.js';
import type { Finding } from '../../contracts/finding.js';
import type { Priority, SystemInput } from '../../contracts/input.js';
import type { InteractionsOutput } from '../../contracts/interactions.js';
import type { SettledIssue } from '../../contracts/restructure.js';
import type { WorkflowAnalysis } from '../../contracts/workflows.js';
import { writeArtefact } from '../../core/artefacts.js';
import type { ReasoningEffort } from '../../llm/config.js';
import { callStructured, type StructuredCall, type StructuredResult, type Usage } from '../../llm/structured.js';
import { buildCharacteristicsSchema, buildProposalsSchema } from './contract.js';
import { normalizeCharacteristics, normalizeProposals } from './normalize.js';
import { buildCharacteristicsMessages, buildProposalsMessages } from './prompt.js';
import { checkCharacteristics, checkProposals, emptyInput, notAList, requirementNotAnalysed, type StepFinding } from './rules.js';

const STEP = '6-characteristics';
const PRIORITY_ORDER: readonly Priority[] = ['must', 'should', 'could'];

export interface CharacteristicsOptions {
  /** Questions the Solution Architect has already answered. */
  answered?: readonly AnsweredClarification[];
  /** Answers the pipeline assumed for questions the Solution Architect has not answered (pipeline/answers.ts); never the Solution Architect's. */
  assumed?: readonly AnsweredClarification[];
  /** Issues earlier passes declined or asked the Solution Architect about; the proposals call does not propose a declined move again. */
  settled?: readonly SettledIssue[];
  /** Where this step's artefacts go; every call gets its own sub-directory. */
  artefactDir: string;
  /** Distinguishes repeated runs of the same prompt in the cache. */
  sample?: number;
  reasoningEffort?: ReasoningEffort;
  /** Passed to the wrapper; false forces new calls (measurements). */
  useCache?: boolean;
}

/** Test seam only. */
export interface CharacteristicsDeps {
  callStructured: typeof callStructured;
}

export interface CharacteristicsResult {
  /** False when some finding is blocking. */
  ok: boolean;
  output: CharacteristicsOutput;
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

/**
 * Step 6 (report 4.3.5): one call states the quality needs behind the
 * requirements at the level of the operations and judges their architectural
 * significance; when some need is architectural, a second call proposes the
 * boundary changes that differing needs justify. Code assigns every id, checks
 * every reference per record, derives the priority and the components of each
 * need, and lists the non-functional requirements and constraints no need cites.
 * Proposes only: step 7 applies. Does not mutate its arguments.
 */
export async function analyseCharacteristics(
  input: SystemInput,
  analysis: WorkflowAnalysis,
  components: ComponentsOutput,
  interactions: InteractionsOutput,
  options: CharacteristicsOptions,
  deps: Partial<CharacteristicsDeps> = {},
): Promise<CharacteristicsResult> {
  const { artefactDir } = options;
  const answered = options.answered ?? [];
  const assumed = options.assumed ?? [];
  const answers = { answered, assumed };
  const requirements = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints];
  const requirementIds = requirements.map((r) => r.id);
  const operationIds = analysis.operations.map((o) => o.id);
  const componentIds = components.components.map((c) => c.id);
  writeArtefact(artefactDir, 'input.json', { input, answered, assumed, analysis, components, interactions, ...(options.settled === undefined ? {} : { settled: options.settled }) });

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

  const normalized: { characteristics: unknown[]; proposals: unknown[] } = { characteristics: [], proposals: [] };
  const characteristics: CharacteristicRecord[] = [];
  const proposals: BoundaryProposal[] = [];
  const priorityOf = new Map(requirements.map((r) => [r.id, r.priority]));
  const holderOf = new Map<string, string>();
  for (const c of components.components) for (const op of c.operationIds) if (!holderOf.has(op)) holderOf.set(op, c.id);

  if (componentIds.length === 0) {
    attach([emptyInput()]);
  } else {
    // An empty operation list has no enum to offer: operationIds then stays an empty list.
    const first = await ask(
      'characteristics',
      buildCharacteristicsSchema(requirementIds, operationIds.length > 0 ? operationIds : ['(none)']),
      buildCharacteristicsMessages(input, answers, analysis, components, interactions),
    );
    findings.push(...first.findings);
    const records = first.ok ? normalizeCharacteristics(first.data, { requirementIds, operationIds }) : null;
    if (first.ok && records === null) attach([notAList('characteristics')]);
    if (records !== null) {
      normalized.characteristics = records;
      const checked = checkCharacteristics(records, { requirementIds: new Set(requirementIds), operationIds: new Set(operationIds) });
      for (const { index, record } of checked.kept) {
        const id = `CH${characteristics.length + 1}`;
        idByRecord.set(`/characteristics/${index}`, id);
        const priorities = record.requirementIds.map((r) => priorityOf.get(r) ?? null);
        characteristics.push({
          id,
          quality: record.quality,
          name: record.name,
          sourceRequirementIds: record.requirementIds,
          operationIds: record.operationIds,
          componentIds: [...new Set(record.operationIds.flatMap((op) => (holderOf.has(op) ? [holderOf.get(op)!] : [])))],
          priority: PRIORITY_ORDER.find((p) => priorities.includes(p)) ?? null,
          goal: record.goal,
          conditions: record.conditions,
          architectural: record.architectural,
          effect: record.effect,
          verification: record.verification,
          question: record.question,
        });
      }
      attach(checked.findings);
      const cited = new Set(characteristics.flatMap((c) => c.sourceRequirementIds));
      attach([...input.non_functional_requirements, ...input.constraints].filter((r) => !cited.has(r.id)).map((r) => requirementNotAnalysed(r.id)));

      const architectural = characteristics.filter((c) => c.architectural);
      const holding = components.components.filter((c) => c.operationIds.length > 0);
      // No architectural need, or no component holding an operation: nothing a proposal could rest on.
      if (architectural.length > 0 && holding.length > 0) {
        const second = await ask(
          'proposals',
          buildProposalsSchema(componentIds, operationIds, architectural.map((c) => c.id)),
          buildProposalsMessages(input, answers, analysis, components, interactions, architectural, options.settled ?? []),
        );
        findings.push(...second.findings);
        const proposalRecords = second.ok ? normalizeProposals(second.data, { componentIds, operationIds, characteristicIds: architectural.map((c) => c.id) }) : null;
        if (second.ok && proposalRecords === null) attach([notAList('proposals')]);
        if (proposalRecords !== null) {
          normalized.proposals = proposalRecords;
          const checkedProposals = checkProposals(proposalRecords, {
            operationsOf: new Map(components.components.map((c) => [c.id, c.operationIds])),
            characteristics: new Map(architectural.map((c) => [c.id, c.operationIds])),
          });
          for (const { index, record } of checkedProposals.kept) {
            const id = `P${proposals.length + 1}`;
            idByRecord.set(`/proposals/${index}`, id);
            proposals.push({ id, ...record });
          }
          attach(checkedProposals.findings);
        }
      }
    }
  }

  const output: CharacteristicsOutput = { characteristics, proposals };
  writeArtefact(artefactDir, 'normalized.json', normalized);
  writeArtefact(artefactDir, 'output.json', { ...output, calls });
  writeArtefact(artefactDir, 'findings.json', findings);
  return { ok: !findings.some((f) => f.severity === 'blocking'), output, findings, usage, latencyMs, calls };
}
