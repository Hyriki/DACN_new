import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { CharacteristicsOutput } from '../../contracts/characteristics.js';
import { ComponentsOutput } from '../../contracts/components.js';
import { SystemInput } from '../../contracts/input.js';
import { InteractionsOutput } from '../../contracts/interactions.js';
import { MappingOutput } from '../../contracts/mapping.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { restructure, type RestructureResult } from './step.js';

// Step 7 against the real provider: clinic with the Solution Architect answers × 3 (one pass each, 2 calls when
// something changes). mama-crm's recorded fixtures leave no open issue, so its run makes no call.
// Run with `LIVE_LLM=1 pnpm vitest run src/steps/7-restructure`.
// Artefacts go to out/live/7-restructure/<timestamp>/<run name>/.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one.
// Thresholds live in cases/clinic/gold/7-restructure.expect.json.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/7-restructure/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const load = (name: string) => {
  const interactions = InteractionsOutput.parse(readJson(`${name}/gold/5-interactions.json`).output);
  return {
    input: SystemInput.parse(readJson(`${name}/input.json`)),
    analysis: WorkflowAnalysis.parse(readJson(`${name}/gold/2-workflows.json`).analysis),
    model: { revision: 0, components: ComponentsOutput.parse(readJson(`${name}/gold/3-components.json`).output).components, relationships: interactions.relationships },
    mapping: MappingOutput.parse(readJson(`${name}/gold/4-mapping.json`).output),
    interactions,
    characteristics: CharacteristicsOutput.parse(readJson(`${name}/gold/6-characteristics.json`).output),
  };
};
const clinic = load('clinic');
const mamaCrm = load('mama-crm');
const answers = readJson('clinic/answers.json');
const expectation = readJson('clinic/gold/7-restructure.expect.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
const REASONING_EFFORT = 'low' as const;

const runs: { name: string; result: RestructureResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

async function run(name: string, c: ReturnType<typeof load>, extra: { answered?: unknown[]; sample: number }): Promise<RestructureResult> {
  const result = await restructure(c.input, c.analysis, c.model, c.mapping, c.interactions, c.characteristics, {
    artefactDir: artefactDir(name),
    sample: extra.sample,
    reasoningEffort: REASONING_EFFORT,
    ...(extra.answered === undefined ? {} : { answered: extra.answered as never }),
    ...fresh,
  });
  runs.push({ name, result });
  return result;
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      changed: result.changed,
      revision: result.output.model.revision,
      issues: result.output.issues.length,
      open: result.output.openIssueIds.length,
      changes: count(result.output.changes, (c) => c.kind),
      components: result.output.model.components.length,
      coverage: `${result.output.mapping.coverage.covered} covered, ${result.output.mapping.coverage.partial} partial, ${result.output.mapping.coverage.notCovered} not`,
      calls: result.calls,
      findings: count(result.findings, (f) => f.ruleId),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    const texts = new Map(result.output.model.components.flatMap((c) => c.responsibilities.map((r) => [r.id, `${c.id}: ${r.text}`] as const)));
    console.log(`${name} changes:\n${result.output.changes.map((c) => `  ${c.kind} ${c.subjectIds.join(',')} [${c.issueIds.join(',')}] ${texts.get(c.subjectIds[0]!) ?? ''} | ${c.reason}`).join('\n')}`);
    const notable = result.findings.filter((f) => f.severity !== 'info');
    if (notable.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(notable, null, 2)}`);
  }
});

describe('7-restructure (live)', { timeout: 20 * 60_000 }, () => {
  it('A. clinic x 3 with the Solution Architect answers: ok, changed, every issue answered, R2 covered', async () => {
    const samples: number = expectation.samples;
    const results: RestructureResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) results.push(await run(`clinic-${sample}`, clinic, { answered: answers.answers, sample }));
    for (const result of results) {
      expect(result.ok).toBe(true);
      expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
      expect(result.changed).toBe(true);
      expect(result.output.model.revision).toBe(1);
      expect(result.output.openIssueIds.length).toBeLessThanOrEqual(expectation.maxOpenIssues);
      for (const id of expectation.mustCover as string[]) {
        expect(result.output.mapping.mappings.find((m) => m.target.requirementId === id && m.target.criterionIndex === null)?.status, `${id} covered`).toBe('covered');
      }
    }
  });

  it('B. mama-crm: no open issue, so no call and no change', async () => {
    const result = await run('mama-crm-0', mamaCrm, { sample: 0 });
    expect(result).toMatchObject({ ok: true, changed: false, calls: 0 });
  });
});
