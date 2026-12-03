import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { SystemInput } from '../../contracts/input.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { RULES } from './rules.js';
import { type ComponentsResult, identifyComponents } from './step.js';

// Step 3 against the real provider: 4 runs (clinic with the Solution Architect answers × 3, mama-crm × 1).
// 8 LLM calls when nothing is retried (2 per run), below the default LLM_MAX_CALLS of 20.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/3-components`.
// Artefacts go to out/live/3-components/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/<case>/gold/3-components.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/3-components/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const clinicAnalysis = WorkflowAnalysis.parse(readJson('clinic/gold/2-workflows.json').analysis);
const mamaCrmAnalysis = WorkflowAnalysis.parse(readJson('mama-crm/gold/2-workflows.json').analysis);
const answers = readJson('clinic/answers.json');
const clinicExpect = readJson('clinic/gold/3-components.expect.json');
const mamaCrmExpect = readJson('mama-crm/gold/3-components.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the expectations are for `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; result: ComponentsResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(
  name: string,
  input: SystemInput,
  analysis: WorkflowAnalysis,
  extra: { answered?: Parameters<typeof identifyComponents>[2]['answered']; sample: number },
): Promise<ComponentsResult> {
  const result = await identifyComponents(input, analysis, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered }),
    ...fresh,
  });
  runs.push({ name, result });
  return result;
}

function check(result: ComponentsResult, expectation: { minComponents: number; maxUnassignedOperations: number }): void {
  expect(result.ok).toBe(true);
  expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  expect(result.output.components.length).toBeGreaterThanOrEqual(expectation.minComponents);
  expect(result.findings.filter((f) => f.ruleId === RULES.UNASSIGNED_OPERATION).length).toBeLessThanOrEqual(expectation.maxUnassignedOperations);
  for (const component of result.output.components) {
    expect(component.responsibilities.length, `${component.id} ${component.name} has a responsibility`).toBeGreaterThanOrEqual(1);
  }
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      components: result.output.components.length,
      external: result.output.components.filter((c) => c.kind === 'external_system').length,
      responsibilities: result.output.components.reduce((n, c) => n + c.responsibilities.length, 0),
      unassigned: result.findings.filter((f) => f.ruleId === RULES.UNASSIGNED_OPERATION).length,
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    console.log(`Components of ${name}: ${result.output.components.map((c) => `${c.id} ${c.name}`).join(' | ') || '-'}`);
    if (result.findings.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(result.findings, null, 2)}`);
  }
});

describe('3-components (live)', { timeout: 15 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, minimum components, every component has a responsibility', async () => {
    const samples: number = clinicExpect.samples;
    expect(Number.isInteger(samples) && samples > 0, 'samples is a positive integer').toBe(true);
    const results: ComponentsResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) {
      results.push(await run(`clinic-${sample}`, clinic, clinicAnalysis, { answered: answers.answers, sample }));
    }
    for (const result of results) check(result, clinicExpect);
  });

  it('B. mama-crm x 1: ok with the minimum counts', async () => {
    // No content gold for this case: the thresholds are provisional until measured.
    const result = await run('mama-crm-0', mamaCrm, mamaCrmAnalysis, { sample: 0 });
    check(result, mamaCrmExpect);
  });
});
