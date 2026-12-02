import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ComponentsOutput } from '../../contracts/components.js';
import { SystemInput } from '../../contracts/input.js';
import { InteractionsOutput } from '../../contracts/interactions.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { RULES } from './rules.js';
import { analyseCharacteristics, type CharacteristicsOptions, type CharacteristicsResult } from './step.js';

// Step 6 against the real provider: 4 runs (clinic with the Solution Architect answers × 3, mama-crm × 1).
// At most 8 LLM calls when nothing is retried (2 per run), below the default LLM_MAX_CALLS of 20.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/6-characteristics`.
// Artefacts go to out/live/6-characteristics/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/<case>/gold/6-characteristics.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/6-characteristics/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

interface CaseInput {
  input: SystemInput;
  analysis: WorkflowAnalysis;
  components: ComponentsOutput;
  interactions: InteractionsOutput;
}
const load = (name: string): CaseInput => ({
  input: SystemInput.parse(readJson(`${name}/input.json`)),
  analysis: WorkflowAnalysis.parse(readJson(`${name}/gold/2-workflows.json`).analysis),
  components: ComponentsOutput.parse(readJson(`${name}/gold/3-components.json`).output),
  interactions: InteractionsOutput.parse(readJson(`${name}/gold/5-interactions.json`).output),
});
const clinic = load('clinic');
const mamaCrm = load('mama-crm');
const answers = readJson('clinic/answers.json');
const clinicExpect = readJson('clinic/gold/6-characteristics.expect.json');
const mamaCrmExpect = readJson('mama-crm/gold/6-characteristics.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the expectations are for `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; result: CharacteristicsResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(name: string, c: CaseInput, extra: { answered?: CharacteristicsOptions['answered']; sample: number }): Promise<CharacteristicsResult> {
  const result = await analyseCharacteristics(c.input, c.analysis, c.components, c.interactions, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered }),
    ...fresh,
  });
  runs.push({ name, result });
  return result;
}

function check(result: CharacteristicsResult): void {
  expect(result.ok).toBe(true);
  expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
  expect(result.findings.filter((f) => f.ruleId === RULES.REQUIREMENT_NOT_ANALYSED)).toEqual([]);
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      characteristics: result.output.characteristics.length,
      architectural: result.output.characteristics.filter((c) => c.architectural).length,
      quality: count(result.output.characteristics, (c) => c.quality),
      questions: result.output.characteristics.filter((c) => c.question !== null).length,
      proposals: result.output.proposals.length,
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    console.log(
      `${name} characteristics:\n${result.output.characteristics
        .map((c) => `  ${c.architectural ? 'A' : '-'} ${c.quality} [${c.sourceRequirementIds.join(',')}] ops=${c.operationIds.join(',') || '-'}: ${c.name}${c.question ? ` | Q: ${c.question}` : ''}`)
        .join('\n')}`,
    );
    console.log(`${name} proposals:\n${result.output.proposals.map((p) => `  ${p.componentId} -> ${p.targetComponentId ?? 'new'} ops=${p.operationIds.join(',')} [${p.characteristicIds.join(',')}]: ${p.reason}`).join('\n')}`);
    const notable = result.findings.filter((f) => f.severity !== 'info');
    if (notable.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(notable, null, 2)}`);
  }
});

describe('6-characteristics (live)', { timeout: 20 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, every NFR and constraint analysed, no unsupported split', async () => {
    const samples: number = clinicExpect.samples;
    expect(Number.isInteger(samples) && samples > 0, 'samples is a positive integer').toBe(true);
    const results: CharacteristicsResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) results.push(await run(`clinic-${sample}`, clinic, { answered: answers.answers, sample }));
    for (const result of results) {
      check(result);
      expect(result.output.proposals.length).toBeLessThanOrEqual(clinicExpect.maxProposals);
    }
  });

  it('B. mama-crm x 1: ok, every NFR and constraint analysed, enough characteristics', async () => {
    // No content gold for this case: the threshold is provisional until measured.
    const result = await run('mama-crm-0', mamaCrm, { sample: 0 });
    check(result);
    expect(result.output.characteristics.length).toBeGreaterThanOrEqual(mamaCrmExpect.minCharacteristics);
  });
});
