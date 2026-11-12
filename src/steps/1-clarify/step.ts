import type { AnsweredClarification, ClarificationRecord } from '../../contracts/clarification.js';
import type { Finding } from '../../contracts/finding.js';
import type { SystemInput } from '../../contracts/input.js';
import { writeArtefact } from '../../core/artefacts.js';
import type { ReasoningEffort } from '../../llm/config.js';
import { callStructured, type Usage } from '../../llm/structured.js';
import { buildLlmSchema } from './contract.js';
import { normalizeIssues } from './normalize.js';
import { buildMessages } from './prompt.js';
import { checkIssues, emptyResult, type IssueFinding, notAList } from './rules.js';

const STEP = '1-clarify';

export interface ClarifyOptions {
  /** Questions the BA has already answered; they are not asked again. */
  answered?: readonly AnsweredClarification[];
  /** Where this step's artefacts go (the wrapper writes request.json and raw.json there too). */
  artefactDir: string;
  /** Distinguishes repeated runs of the same prompt in the cache. */
  sample?: number;
  reasoningEffort?: ReasoningEffort;
}

/** Test seam only. */
export interface ClarifyDeps {
  callStructured: typeof callStructured;
}

export interface ClarifyResult {
  /** False when the LLM wrapper reported a blocking finding or the response has no issue list. */
  ok: boolean;
  issues: ClarificationRecord[];
  findings: Finding[];
  usage: Usage;
  latencyMs: number;
}

/**
 * Step 1 (report 4.2): one pass from the validated input, plus the questions
 * already answered, to a list of clarification issues. Does not mutate `input`.
 */
export async function clarify(input: SystemInput, options: ClarifyOptions, deps: Partial<ClarifyDeps> = {}): Promise<ClarifyResult> {
  const { artefactDir } = options;
  const answered = options.answered ?? [];
  const requirementIds = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r) => r.id);
  writeArtefact(artefactDir, 'input.json', { input, answered });

  const response = await (deps.callStructured ?? callStructured)({
    step: STEP,
    name: 'issues',
    schema: buildLlmSchema(requirementIds),
    messages: buildMessages(input, answered),
    artefactDir,
    ...(options.sample === undefined ? {} : { sample: options.sample }),
    ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }),
  });

  let issues: ClarificationRecord[] = [];
  let findings: Finding[] = response.findings;
  let normalized: unknown[] | null = null;

  if (response.ok) {
    normalized = normalizeIssues(response.data);
    const checked = normalized === null ? { kept: [], findings: [notAList()] } : checkIssues(normalized, requirementIds);
    if (normalized !== null && checked.kept.length === 0 && requirementIds.length > 0) checked.findings.push(emptyResult(requirementIds.length));
    issues = checked.kept.map(({ issue }, position) => ({ id: `I${position + 1}`, ...issue, raisedBy: STEP, status: 'open', answer: null }));
    const idByIndex = new Map(checked.kept.map(({ index }, position) => [index, issues[position]!.id]));
    const stepFindings = checked.findings.map(({ index, ...finding }: IssueFinding): Finding => {
      const recordId = index === null ? undefined : idByIndex.get(index);
      return recordId === undefined ? finding : { ...finding, recordId };
    });
    findings = [...response.findings, ...stepFindings];
  }

  writeArtefact(artefactDir, 'normalized.json', { issues: normalized });
  writeArtefact(artefactDir, 'output.json', { issues });
  writeArtefact(artefactDir, 'findings.json', findings);
  const ok = response.ok && !findings.some((f) => f.severity === 'blocking');
  return { ok, issues, findings, usage: response.usage, latencyMs: response.latencyMs };
}
