import { join } from 'node:path';
import type { AnsweredClarification } from '../../contracts/clarification.js';
import type { ComponentsOutput } from '../../contracts/components.js';
import type { Finding } from '../../contracts/finding.js';
import type { SystemInput } from '../../contracts/input.js';
import type { ConcernRecord, InteractionRecord, InteractionsOutput, ScenarioRecord } from '../../contracts/interactions.js';
import type { MappingOutput } from '../../contracts/mapping.js';
import type { SettledIssue } from '../../contracts/restructure.js';
import type { WorkflowAnalysis } from '../../contracts/workflows.js';
import { writeArtefact } from '../../core/artefacts.js';
import type { ReasoningEffort } from '../../llm/config.js';
import { callStructured, type StructuredCall, type StructuredResult, type Usage } from '../../llm/structured.js';
import { buildConcernsSchema, buildRelationshipsSchema, buildScenariosSchema, buildSourceTable } from './contract.js';
import { normalizeConcerns, normalizeRelationships, normalizeScenarios } from './normalize.js';
import { buildConcernsMessages, buildRelationshipsMessages, buildScenariosMessages } from './prompt.js';
import { type Checked, checkConcerns, checkGraph, checkRelationships, checkScenarios, emptyInput, type ListName, notAList, type StepFinding, unusedRelationship, workflowNotWalked } from './rules.js';

const STEP = '5-interactions';

export interface InteractionsOptions {
  /** Questions the Solution Architect has already answered. */
  answered?: readonly AnsweredClarification[];
  /** Answers the pipeline assumed for questions the Solution Architect has not answered (pipeline/answers.ts); never the Solution Architect's. */
  assumed?: readonly AnsweredClarification[];
  /**
   * The relationships of the current model, for a recheck after step 7: the
   * relationships call is skipped and the scenario and concern calls walk
   * through these, keeping their ids. Absent on the first pass.
   */
  relationships?: readonly InteractionRecord[];
  /** Issues earlier passes declined or asked the Solution Architect about; the scenario and concern calls do not raise them again. */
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
export interface InteractionsDeps {
  callStructured: typeof callStructured;
}

export interface InteractionsResult {
  /** False when some finding is blocking. */
  ok: boolean;
  output: InteractionsOutput;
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
 * Step 5 (report 4.3.4): three calls in a row. The first states the dependencies
 * between the step 3 components, the second walks through representative
 * scenarios against them, the third reviews responsibilities and boundaries.
 * Code assigns every id, checks every reference per record and derives the
 * workflows a dependency serves, the dependencies inside each scenario, the
 * owners of the responsibilities a concern names, the workflows no scenario
 * walks through and the dependencies no scenario uses. Given `relationships`
 * (a recheck after step 7), the first call is skipped and those dependencies
 * are walked through with their ids. Does not mutate its arguments.
 */
export async function analyseInteractions(
  input: SystemInput,
  analysis: WorkflowAnalysis,
  components: ComponentsOutput,
  mapping: MappingOutput,
  options: InteractionsOptions,
  deps: Partial<InteractionsDeps> = {},
): Promise<InteractionsResult> {
  const { artefactDir } = options;
  const answered = options.answered ?? [];
  const assumed = options.assumed ?? [];
  const answers = { answered, assumed };
  const componentIds = components.components.map((c) => c.id);
  const operationIds = analysis.operations.map((o) => o.id);
  const workflowIds = analysis.workflows.map((w) => w.id);
  const requirementIds = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r) => r.id);
  const responsibilityIds = components.components.flatMap((c) => c.responsibilities.map((r) => r.id));
  const sources = buildSourceTable(input);
  writeArtefact(artefactDir, 'input.json', { input, answered, assumed, analysis, components, mapping, ...(options.relationships === undefined ? {} : { relationships: options.relationships }), ...(options.settled === undefined ? {} : { settled: options.settled }) });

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

  const normalized: Record<ListName, unknown[]> = { relationships: [], scenarios: [], concerns: [] };
  /** One call: ask, normalize, check. Null when the step has to stop. */
  async function round<T>(
    name: ListName,
    schema: StructuredCall['schema'],
    messages: StructuredCall['messages'],
    normalize: (data: Record<string, unknown> | undefined) => unknown[] | null,
    check: (records: unknown[]) => { kept: Checked<T>[]; findings: StepFinding[] },
    prefix: string,
  ): Promise<{ kept: Checked<T>[]; ids: string[]; findings: StepFinding[] } | null> {
    const response = await ask(name, schema, messages);
    findings.push(...response.findings);
    if (!response.ok) return null;
    const records = normalize(response.data);
    if (records === null) {
      attach([notAList(name)]);
      return null;
    }
    normalized[name] = records;
    const checked = check(records);
    const ids = checked.kept.map(({ index }, position) => {
      const id = `${prefix}${position + 1}`;
      idByRecord.set(`/${name}/${index}`, id);
      return id;
    });
    return { ...checked, ids };
  }

  const relationships: InteractionRecord[] = [];
  const scenarios: ScenarioRecord[] = [];
  const concerns: ConcernRecord[] = [];

  if (componentIds.length === 0 || operationIds.length === 0) {
    attach([emptyInput(componentIds.length === 0 ? 'component' : 'operation')]);
  } else {
    /** Each relationship with its position in its list; null when the relationships call failed. */
    let listed: { index: number; id: string }[] | null = null;
    if (options.relationships !== undefined) {
      options.relationships.forEach((r, index) => {
        relationships.push(structuredClone(r));
        idByRecord.set(`/relationships/${index}`, r.id);
      });
      listed = options.relationships.map((r, index) => ({ index, id: r.id }));
    } else {
      const first = await round(
        'relationships',
        buildRelationshipsSchema(componentIds, operationIds, requirementIds),
        buildRelationshipsMessages(input, answers, analysis, components),
        (data) => normalizeRelationships(data, { componentIds, operationIds, requirementIds }),
        (records) => checkRelationships(records, { componentIds: new Set(componentIds), operationIds: new Set(operationIds), requirementIds: new Set(requirementIds) }),
        'REL',
      );
      if (first !== null) {
        const workflowsOf = (ops: readonly string[]) => analysis.workflows.filter((w) => w.operationIds.some((id) => ops.includes(id))).map((w) => w.id);
        first.kept.forEach(({ record }, position) => {
          relationships.push({
            id: first.ids[position]!,
            from: record.from,
            to: record.to,
            capability: record.capability,
            sourceRequirementIds: record.requirementIds,
            basis: record.basis,
            mode: record.mode,
            rationale: record.rationale,
            operationIds: record.operationIds,
            workflowIds: workflowsOf(record.operationIds),
          });
        });
        attach(first.findings);
        listed = first.kept.map(({ index }, position) => ({ index, id: first.ids[position]! }));
      }
    }
    if (listed !== null) {
      const second = await round(
        'scenarios',
        buildScenariosSchema(workflowIds, sources.keys, componentIds),
        buildScenariosMessages(input, answers, analysis, components, relationships, options.settled ?? []),
        (data) => normalizeScenarios(data, { workflowIds, sourceKeys: sources.keys, componentIds }),
        (records) => checkScenarios(records, { workflowIds: new Set(workflowIds), sourceKeys: new Set(sources.keys), componentIds: new Set(componentIds) }),
        'S',
      );
      if (second !== null) {
        second.kept.forEach(({ record }, position) => {
          const inside = new Set(record.componentIds);
          scenarios.push({
            id: second.ids[position]!,
            name: record.name,
            workflowId: record.workflowId,
            kind: record.kind,
            sources: record.sources.map((key) => sources.refs.get(key)!),
            componentIds: record.componentIds,
            relationshipIds: relationships.filter((r) => inside.has(r.from) && inside.has(r.to)).map((r) => r.id),
            walkthrough: record.walkthrough,
            status: record.status,
            uncovered: record.uncovered,
            assumptions: record.assumptions,
          });
        });
        attach(second.findings);
        const walked = new Set(scenarios.map((s) => s.workflowId));
        attach(workflowIds.filter((id) => !walked.has(id)).map(workflowNotWalked));
        const used = new Set(scenarios.flatMap((s) => s.relationshipIds));
        attach(listed.flatMap(({ index, id }) => (used.has(id) ? [] : [unusedRelationship(index, id)])));

        const owner = new Map<string, string>();
        for (const c of components.components) for (const r of c.responsibilities) if (!owner.has(r.id)) owner.set(r.id, c.id);
        // The concerns schema needs a non-empty responsibility list; without one the call is skipped.
        if (responsibilityIds.length > 0) {
          const third = await round(
            'concerns',
            buildConcernsSchema(componentIds, responsibilityIds, requirementIds),
            buildConcernsMessages(input, answers, analysis, components, mapping, relationships, scenarios, options.settled ?? []),
            (data) => normalizeConcerns(data, { componentIds, responsibilityIds, requirementIds }),
            (records) => checkConcerns(records, { componentIds: new Set(componentIds), responsibilityIds: new Set(responsibilityIds), requirementIds: new Set(requirementIds) }),
            'CN',
          );
          if (third !== null) {
            third.kept.forEach(({ record }, position) => {
              const owners = record.responsibilityIds.flatMap((id) => (owner.has(id) ? [owner.get(id)!] : []));
              concerns.push({
                id: third.ids[position]!,
                kind: record.kind,
                componentIds: [...new Set([...record.componentIds, ...owners])],
                responsibilityIds: record.responsibilityIds,
                sourceRequirementIds: record.requirementIds,
                description: record.description,
              });
            });
            attach(third.findings);
          }
        }
      }
    }
  }

  attach(checkGraph(components.components, relationships));

  const output: InteractionsOutput = { relationships, scenarios, concerns };
  writeArtefact(artefactDir, 'normalized.json', normalized);
  writeArtefact(artefactDir, 'output.json', { ...output, calls });
  writeArtefact(artefactDir, 'findings.json', findings);
  return { ok: !findings.some((f) => f.severity === 'blocking'), output, findings, usage, latencyMs, calls };
}
