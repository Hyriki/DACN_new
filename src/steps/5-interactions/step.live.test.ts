import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ComponentsOutput } from '../../contracts/components.js';
import { SystemInput } from '../../contracts/input.js';
import { MappingOutput } from '../../contracts/mapping.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { RULES } from './rules.js';
import { analyseInteractions, type InteractionsOptions, type InteractionsResult } from './step.js';

// Step 5 against the real provider: 4 runs (clinic with the Solution Architect answers × 3, mama-crm × 1).
// 12 LLM calls when nothing is retried (3 per run), below the default LLM_MAX_CALLS of 20.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/5-interactions`.
// Artefacts go to out/live/5-interactions/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/<case>/gold/5-interactions.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/5-interactions/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

interface CaseInput {
  input: SystemInput;
  analysis: WorkflowAnalysis;
  components: ComponentsOutput;
  mapping: MappingOutput;
}
const load = (name: string): CaseInput => ({
  input: SystemInput.parse(readJson(`${name}/input.json`)),
  analysis: WorkflowAnalysis.parse(readJson(`${name}/gold/2-workflows.json`).analysis),
  components: ComponentsOutput.parse(readJson(`${name}/gold/3-components.json`).output),
  mapping: MappingOutput.parse(readJson(`${name}/gold/4-mapping.json`).output),
});
const clinic = load('clinic');
const mamaCrm = load('mama-crm');
const answers = readJson('clinic/answers.json');
const clinicExpect = readJson('clinic/gold/5-interactions.expect.json');
const mamaCrmExpect = readJson('mama-crm/gold/5-interactions.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the expectations are for `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; result: InteractionsResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(name: string, c: CaseInput, extra: { answered?: InteractionsOptions['answered']; sample: number }): Promise<InteractionsResult> {
  const result = await analyseInteractions(c.input, c.analysis, c.components, c.mapping, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered }),
    ...fresh,
  });
  runs.push({ name, result });
  return result;
}

function check(result: InteractionsResult, expectation: { minRelationships: number; minScenarios: number }): void {
  expect(result.ok).toBe(true);
  expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  expect(result.output.relationships.length).toBeGreaterThanOrEqual(expectation.minRelationships);
  expect(result.output.scenarios.length).toBeGreaterThanOrEqual(expectation.minScenarios);
  expect(result.findings.filter((f) => f.ruleId === RULES.WORKFLOW_NOT_WALKED)).toEqual([]);
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      relationships: result.output.relationships.length,
      basis: count(result.output.relationships, (r) => r.basis),
      mode: count(result.output.relationships, (r) => r.mode),
      scenarios: result.output.scenarios.length,
      status: count(result.output.scenarios, (s) => s.status),
      assumptions: result.output.scenarios.reduce((n, s) => n + s.assumptions.length, 0),
      concerns: count(result.output.concerns, (c) => c.kind),
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    const names = new Map(result.output.relationships.map((r) => [r.id, `${r.from}->${r.to} ${r.capability} [${r.basis}; ${r.mode}] ${r.rationale ?? ''}`]));
    console.log(`${name} relationships:\n${[...names.values()].map((s) => `  ${s}`).join('\n')}`);
    console.log(`${name} scenarios:\n${result.output.scenarios.map((s) => `  ${s.workflowId ?? '-'} ${s.kind} ${s.status} ${s.componentIds.join(',')}: ${s.name}${s.uncovered ? ` | ${s.uncovered}` : ''}`).join('\n')}`);
    console.log(`${name} concerns:\n${result.output.concerns.map((c) => `  ${c.kind} ${c.componentIds.join(',')}: ${c.description}`).join('\n')}`);
    const notable = result.findings.filter((f) => f.severity !== 'info');
    if (notable.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(notable, null, 2)}`);
  }
});

describe('5-interactions (live)', { timeout: 20 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, enough relationships and scenarios, every workflow walked, the R2 gap found in a scenario or a concern', async () => {
    const samples: number = clinicExpect.samples;
    expect(Number.isInteger(samples) && samples > 0, 'samples is a positive integer').toBe(true);
    const results: InteractionsResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) results.push(await run(`clinic-${sample}`, clinic, { answered: answers.answers, sample }));
    for (const result of results) {
      check(result, clinicExpect);
      // The gap may surface in the walkthrough or in the review; the gold records it in both.
      const id: string = clinicExpect.gapRequirementId;
      const inScenario = result.output.scenarios.some((s) => s.status !== 'covered' && s.sources.some((ref) => ref.requirementId === id));
      const inConcern = result.output.concerns.some((c) => c.sourceRequirementIds.includes(id));
      expect(inScenario || inConcern, `a partial or not_covered scenario, or a concern, citing ${id}`).toBe(true);
    }
  });

  it('B. mama-crm x 1: ok with the minimum counts', async () => {
    // No content gold for this case: the thresholds are provisional until measured.
    check(await run('mama-crm-0', mamaCrm, { sample: 0 }), mamaCrmExpect);
  });
});
