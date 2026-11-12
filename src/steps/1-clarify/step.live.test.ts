import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { ClarificationRecord } from '../../contracts/clarification.js';
import { SystemInput } from '../../contracts/input.js';
import { clarify, type ClarifyResult } from './step.js';

// Step 1 against the real provider: 7 calls (clinic × 3, clinic with answers × 1,
// mama-crm × 3). Run with `LIVE_LLM=1 pnpm vitest run src/steps/1-clarify`.
// Artefacts go to runs/_live/1-clarify/<timestamp>/<run name>/.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`runs/_live/1-clarify/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const answers = readJson('clinic/answers.json');
const gold = readJson('clinic/gold/1-clarify.json');

interface GoldEntry {
  id: string;
  requirementId: string;
  kinds?: string[];
  questionPattern: string;
}

/** Matching as described in the gold file's note: cites the requirement and the question fits the pattern. */
function matches(issue: ClarificationRecord, entry: GoldEntry): boolean {
  return (
    issue.requirementIds.includes(entry.requirementId) &&
    (entry.kinds === undefined || entry.kinds.includes(issue.kind)) &&
    issue.question !== null &&
    new RegExp(entry.questionPattern, 'iu').test(issue.question)
  );
}
const hits = (result: ClarifyResult, entry: GoldEntry) => result.issues.filter((issue) => matches(issue, entry));

const G1: GoldEntry = gold.mustRaise[0];
const N1: GoldEntry = gold.alreadyInInput[0];

const runs: { name: string; result: ClarifyResult }[] = [];

function count<T>(items: T[], key: (item: T) => string): string {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
}

afterAll(() => {
  console.table(
    runs.map(({ name, result }) => ({
      run: name,
      ok: result.ok,
      issues: result.issues.length,
      kind: count(result.issues, (i) => i.kind),
      neededBy: count(result.issues, (i) => i.neededBy),
      findings: count(result.findings, (f) => f.ruleId),
      G1: name.startsWith('C') ? '-' : hits(result, G1).length,
      N1: name.startsWith('C') ? '-' : hits(result, N1).length,
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  for (const { name, result } of runs) {
    if (name === 'A-0' || name === 'C-0') console.log(`Issues of ${name}:\n${JSON.stringify(result.issues, null, 2)}`);
    if (result.findings.length > 0) console.log(`Findings of ${name}:\n${JSON.stringify(result.findings, null, 2)}`);
  }
});

describe('1-clarify (live)', { timeout: 15 * 60_000 }, () => {
  it('A. clinic × 3 without answers: raises G1, does not re-ask N1', async () => {
    const samples: number = gold.thresholds.samples;
    const results: ClarifyResult[] = [];
    for (let sample = 0; sample < samples; sample += 1) {
      const result = await clarify(clinic, { artefactDir: artefactDir(`A-${sample}`), sample });
      runs.push({ name: `A-${sample}`, result });
      results.push(result);
    }
    for (const result of results) {
      expect(result.ok).toBe(true);
      expect(result.findings.filter((f) => f.severity !== 'info')).toEqual([]);
    }
    const g1 = results.filter((r) => hits(r, G1).length > 0).length;
    const n1 = results.filter((r) => hits(r, N1).length > 0).length;
    console.log(`A: G1 raised in ${g1}/${samples} runs (min ${gold.thresholds.mustRaiseMinHits}); N1 asked in ${n1}/${samples} runs (max ${gold.thresholds.alreadyInInputMaxHits})`);
    expect(g1).toBeGreaterThanOrEqual(gold.thresholds.mustRaiseMinHits);
    expect(n1).toBeLessThanOrEqual(gold.thresholds.alreadyInInputMaxHits);
  });

  it('B. clinic with the answered question: G1 is not asked again', async () => {
    const result = await clarify(clinic, { artefactDir: artefactDir('B'), answered: answers.answers });
    runs.push({ name: 'B', result });
    expect(result.ok).toBe(true);
    const again = hits(result, G1);
    if (again.length > 0) console.log(`B: issues matching G1:\n${JSON.stringify(again, null, 2)}`);
    expect(again).toEqual([]);
  });

  it('C. mama-crm × 3: every call succeeds', async () => {
    // No gold for this case: content is not checked, only that the step runs. Empty results show as STEP1-EMPTY-RESULT in the table.
    const results: ClarifyResult[] = [];
    for (let sample = 0; sample < 3; sample += 1) {
      const result = await clarify(mamaCrm, { artefactDir: artefactDir(`C-${sample}`), sample });
      runs.push({ name: `C-${sample}`, result });
      results.push(result);
    }
    for (const result of results) expect(result.ok).toBe(true);
  });
});
