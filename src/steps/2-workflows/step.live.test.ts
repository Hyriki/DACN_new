import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { SystemInput } from '../../contracts/input.js';
import { analyseWorkflows, type WorkflowsOptions, type WorkflowsResult } from './step.js';

// Step 2 against the real provider: 5 runs (clinic with the Solution Architect answers × 3, clinic with the same
// answer given as an assumed one × 1, mama-crm × 1). 20 LLM calls when nothing is retried (4 per run:
// functional operations, non-functional operations, workflows, data-policy), below the default LLM_MAX_CALLS of 40.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/2-workflows`.
// Artefacts go to out/live/2-workflows/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/<case>/gold/2-workflows.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/2-workflows/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const answers = readJson('clinic/answers.json');
const clinicExpect = readJson('clinic/gold/2-workflows.expect.json');
const mamaCrmExpect = readJson('mama-crm/gold/2-workflows.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the expectations are for `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; input: SystemInput; result: WorkflowsResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(name: string, input: SystemInput, extra: { answered?: WorkflowsOptions['answered']; assumed?: WorkflowsOptions['assumed']; sample: number }): Promise<WorkflowsResult> {
  const result = await analyseWorkflows(input, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered }),
    ...(extra.assumed === undefined ? {} : { assumed: extra.assumed }),
    ...fresh,
  });
  runs.push({ name, input, result });
  return result;
}

function check(result: WorkflowsResult, expectation: { minOperations: number; minWorkflows: number }): void {
  expect(result.ok).toBe(true);
  expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  expect(result.output.operations.length).toBeGreaterThanOrEqual(expectation.minOperations);
  expect(result.output.workflows.length).toBeGreaterThanOrEqual(expectation.minWorkflows);
}

/** Requirements cited by some operation: all, and how many of them are not functional. */
function cited(input: SystemInput, result: WorkflowsResult): string {
  const ids = new Set(result.output.operations.flatMap((op) => op.sources.map((s) => s.requirementId)));
  const functional = new Set(input.functional_requirements.map((r) => r.id));
  const total = input.functional_requirements.length + input.non_functional_requirements.length + input.constraints.length;
  return `${ids.size}/${total} (non-FR ${[...ids].filter((id) => !functional.has(id)).length})`;
}

afterAll(() => {
  console.table(
    runs.map(({ name, input, result }) => ({
      run: name,
      ok: result.ok,
      operations: result.output.operations.length,
      workflows: result.output.workflows.length,
      data: result.output.data.length,
      singleUseData: result.output.data.filter((d) => new Set([...d.readBy, ...d.writtenBy]).size === 1).length,
      policy: count(result.output.data, (d) => d.policy),
      rules: result.output.rules.length,
      basis: count(result.output.operations, (op) => op.basis),
      cited: cited(input, result),
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    if (name === 'clinic-0') console.log(`Output of ${name}:\n${JSON.stringify(result.output, null, 2)}`);
    console.log(`Data policies of ${name}:\n${result.output.data.map((d) => `  ${d.id} ${d.name}: ${d.policy}${d.policyReason ? ` (${d.policyReason})` : ''}`).join('\n')}`);
    if (result.findings.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(result.findings, null, 2)}`);
  }
});

describe('2-workflows (live)', { timeout: 15 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, minimum counts, R1/R2/R4 cited', async () => {
    const samples: number = clinicExpect.samples;
    const mustCover: string[] = clinicExpect.mustCoverRequirementIds;
    const results: WorkflowsResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) {
      results.push(await run(`clinic-${sample}`, clinic, { answered: answers.answers, sample }));
    }
    for (const result of results) {
      check(result, clinicExpect);
      for (const id of mustCover) {
        expect(
          result.output.operations.some((operation) => operation.sources.some((s) => s.requirementId === id)),
          `${id} is cited by an operation`,
        ).toBe(true);
      }
    }
  });

  it('C. clinic x 1 with the Solution Architect answer given as an assumed one: ok, minimum counts, R1/R2/R4 cited', async () => {
    const result = await run('clinic-assumed-0', clinic, { assumed: answers.answers, sample: 0 });
    check(result, clinicExpect);
    for (const id of clinicExpect.mustCoverRequirementIds as string[]) {
      expect(result.output.operations.some((operation) => operation.sources.some((s) => s.requirementId === id))).toBe(true);
    }
  });

  it('B. mama-crm x 1: ok with the minimum counts', async () => {
    // No content gold for this case: the minimums are provisional until measured.
    const result = await run('mama-crm-0', mamaCrm, { sample: 0 });
    check(result, mamaCrmExpect);
  });
});
