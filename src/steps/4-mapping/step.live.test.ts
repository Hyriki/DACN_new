import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ComponentsOutput } from '../../contracts/components.js';
import { SystemInput } from '../../contracts/input.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { buildTargetTable, targetKey } from './contract.js';
import { type MappingOptions, type MappingResult, mapRequirements } from './step.js';

// Step 4 against the real provider: 4 runs (clinic with the Solution Architect answers × 3, mama-crm × 1).
// 6 LLM calls when nothing is retried (1 per clinic run, 3 for mama-crm), below the default LLM_MAX_CALLS of 20.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/4-mapping`.
// Artefacts go to out/live/4-mapping/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/<case>/gold/4-mapping.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/4-mapping/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const clinicAnalysis = WorkflowAnalysis.parse(readJson('clinic/gold/2-workflows.json').analysis);
const mamaCrmAnalysis = WorkflowAnalysis.parse(readJson('mama-crm/gold/2-workflows.json').analysis);
const clinicComponents = ComponentsOutput.parse(readJson('clinic/gold/3-components.json').output);
const mamaCrmComponents = ComponentsOutput.parse(readJson('mama-crm/gold/3-components.json').output);
const answers = readJson('clinic/answers.json');
const clinicExpect = readJson('clinic/gold/4-mapping.expect.json');
const mamaCrmExpect = readJson('mama-crm/gold/4-mapping.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the expectations are for `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; result: MappingResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(
  name: string,
  input: SystemInput,
  analysis: WorkflowAnalysis,
  components: ComponentsOutput,
  extra: { answered?: MappingOptions['answered']; sample: number },
): Promise<MappingResult> {
  const result = await mapRequirements(input, analysis, components, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered }),
    ...fresh,
  });
  runs.push({ name, result });
  return result;
}

function check(result: MappingResult, expectation: { maxUnmapped: number; minCriterionCovered?: number }): void {
  expect(result.ok).toBe(true);
  expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  expect(result.output.unmapped.length).toBeLessThanOrEqual(expectation.maxUnmapped);
  if (expectation.minCriterionCovered !== undefined) expect(result.output.coverage.criterionCovered).toBeGreaterThanOrEqual(expectation.minCriterionCovered);
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      targets: result.output.coverage.targets,
      mapped: result.output.coverage.mapped,
      unmapped: result.output.coverage.unmapped,
      covered: result.output.coverage.covered,
      partial: result.output.coverage.partial,
      notCovered: result.output.coverage.notCovered,
      systemWide: result.output.coverage.systemWide,
      criteria: `${result.output.coverage.criterionCovered}/${result.output.coverage.criterionTargets}`,
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  const clinicRuns = runs.filter((r) => r.name.startsWith('clinic-'));
  if (clinicRuns.length > 0) {
    const statusOf = (result: MappingResult, key: string) => result.output.mappings.find((m) => targetKey(m.target.requirementId, m.target.criterionIndex) === key)?.status ?? '-';
    for (const key of buildTargetTable(clinic).keys) console.log(`${key}: ${clinicRuns.map(({ result }) => statusOf(result, key)).join(' | ')}`);
  }
  for (const { name, result } of runs) {
    if (result.findings.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(result.findings, null, 2)}`);
  }
});

describe('4-mapping (live)', { timeout: 15 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, no unmapped target, enough covered criteria', async () => {
    const samples: number = clinicExpect.samples;
    expect(Number.isInteger(samples) && samples > 0, 'samples is a positive integer').toBe(true);
    const results: MappingResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) {
      results.push(await run(`clinic-${sample}`, clinic, clinicAnalysis, clinicComponents, { answered: answers.answers, sample }));
    }
    for (const result of results) check(result, clinicExpect);
  });

  it('B. mama-crm x 1: ok with the minimum counts', async () => {
    // No content gold for this case: the threshold is provisional until measured.
    const result = await run('mama-crm-0', mamaCrm, mamaCrmAnalysis, mamaCrmComponents, { sample: 0 });
    check(result, mamaCrmExpect);
  });
});
