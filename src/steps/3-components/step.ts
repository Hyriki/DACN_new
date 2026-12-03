import { join } from 'node:path';
import type { AnsweredClarification } from '../../contracts/clarification.js';
import type { ComponentCandidate, ComponentsOutput } from '../../contracts/components.js';
import type { Finding } from '../../contracts/finding.js';
import type { SystemInput } from '../../contracts/input.js';
import type { WorkflowAnalysis } from '../../contracts/workflows.js';
import { writeArtefact } from '../../core/artefacts.js';
import type { ReasoningEffort } from '../../llm/config.js';
import { callStructured, type StructuredCall, type StructuredResult, type Usage } from '../../llm/structured.js';
import { buildComponentsSchema, buildResponsibilitiesSchema, type KeptComponent } from './contract.js';
import { normalizeComponents, normalizeResponsibilities } from './normalize.js';
import { buildComponentsMessages, buildResponsibilitiesMessages } from './prompt.js';
import { checkComponents, checkResponsibilities, emptyInput, emptyResult, noResponsibility, notAList, type StepFinding, unassignedOperation } from './rules.js';

const STEP = '3-components';

export interface ComponentsOptions {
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
}

/** Test seam only. */
export interface ComponentsDeps {
  callStructured: typeof callStructured;
}

export interface ComponentsResult {
  /** False when some finding is blocking. */
  ok: boolean;
  output: ComponentsOutput;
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
 * Step 3 (report 4.3.2): one call proposes the initial components from the
 * operations of step 2, a second call states each kept component's
 * responsibilities. Code assigns every id and derives the unassigned
 * operations. Does not mutate its arguments.
 */
export async function identifyComponents(
  input: SystemInput,
  analysis: WorkflowAnalysis,
  options: ComponentsOptions,
  deps: Partial<ComponentsDeps> = {},
): Promise<ComponentsResult> {
  const { artefactDir } = options;
  const answered = options.answered ?? [];
  const assumed = options.assumed ?? [];
  const answers = { answered, assumed };
  const operationIds = analysis.operations.map((o) => o.id);
  const requirementIds = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r) => r.id);
  writeArtefact(artefactDir, 'input.json', { input, answered, assumed, analysis });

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

  let normalizedComponents: unknown[] = [];
  let normalizedResponsibilities: unknown[] = [];
  const kept: KeptComponent[] = [];
  const keptIndexes: number[] = [];
  const responsibilities = new Map<string, ComponentCandidate['responsibilities']>();

  if (analysis.operations.length === 0) {
    attach([emptyInput()]);
  } else {
    const first = await ask('components', buildComponentsSchema(operationIds), buildComponentsMessages(input, answers, analysis));
    findings.push(...first.findings);
    if (first.ok) {
      const normalized = normalizeComponents(first.data, operationIds);
      if (normalized === null) {
        attach([notAList('components')]);
      } else {
        normalizedComponents = normalized;
        const checked = checkComponents(normalized, { operationIds: new Set(operationIds) });
        for (const { index, record } of checked.kept) {
          const id = `C${kept.length + 1}`;
          kept.push({ ...record, id });
          keptIndexes.push(index);
          idByRecord.set(`/components/${index}`, id);
          responsibilities.set(id, []);
        }
        attach(checked.findings);
        const listed = new Set(kept.flatMap((c) => c.operationIds));
        attach(operationIds.filter((id) => !listed.has(id)).map(unassignedOperation));
        if (kept.length === 0) attach([emptyResult()]);
      }
    }

    if (kept.length > 0) {
      const componentIds = kept.map((c) => c.id);
      const second = await ask('responsibilities', buildResponsibilitiesSchema(componentIds, requirementIds), buildResponsibilitiesMessages(input, answers, analysis, kept));
      findings.push(...second.findings);
      if (second.ok) {
        const normalized = normalizeResponsibilities(second.data, { componentIds, requirementIds });
        if (normalized === null) {
          attach([notAList('responsibilities')]);
        } else {
          normalizedResponsibilities = normalized;
          const checked = checkResponsibilities(normalized, { componentIds: new Set(componentIds), requirementIds: new Set(requirementIds) });
          for (const { index, record } of checked.kept) {
            const own = responsibilities.get(record.componentId)!;
            const id = `${record.componentId}.R${own.length + 1}`;
            own.push({ id, text: record.text, sourceRequirementIds: record.requirementIds, basis: record.basis });
            idByRecord.set(`/responsibilities/${index}`, id);
          }
          attach(checked.findings);
          attach(kept.flatMap((c, position) => (responsibilities.get(c.id)!.length === 0 ? [noResponsibility(keptIndexes[position]!)] : [])));
        }
      }
    }
  }

  const output: ComponentsOutput = {
    components: kept.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      purpose: c.purpose,
      responsibilities: responsibilities.get(c.id)!,
      boundaryRationale: c.boundaryRationale,
      operationIds: c.operationIds,
    })),
  };
  writeArtefact(artefactDir, 'normalized.json', { components: normalizedComponents, responsibilities: normalizedResponsibilities });
  writeArtefact(artefactDir, 'output.json', { ...output, calls });
  writeArtefact(artefactDir, 'findings.json', findings);
  return { ok: !findings.some((f) => f.severity === 'blocking'), output, findings, usage, latencyMs, calls };
}
