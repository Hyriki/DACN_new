import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { ClarificationRecord } from '../../contracts/clarification.js';
import { SystemInput } from '../../contracts/input.js';
import { clarify, type ClarifyResult } from './step.js';

// Step 1 against the real provider: 9 runs (clinic × 3, clinic with answers × 3,
// mama-crm × 3), plus one more call for every run whose first answer is empty. Run with `LIVE_LLM=1 pnpm vitest run src/steps/1-clarify`.
// Artefacts go to out/live/1-clarify/<timestamp>/<run name>/.
// Runs are made one after the other: the provider account allows one request at a time.
// Every call runs at reasoning effort `low`, whatever LLM_REASONING_EFFORT says.
// LIVE_FRESH=1 bypasses the cache, so every call is a new one (`-t "B\."` selects one group).
// Every run adds a line to out/metrics/1-clarify-empty.jsonl; the empty rate only counts new calls.

const ROOT = new URL('../../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`out/live/1-clarify/${stamp}/${name}`, ROOT));
const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`cases/${path}`, ROOT), 'utf8'));

const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const answers = readJson('clinic/answers.json');
const gold = readJson('clinic/gold/1-clarify.json');
const mamaCrmGold = readJson('mama-crm/gold/1-clarify.json');
const fresh = process.env.LIVE_FRESH === '1' ? { useCache: false } : {};
// Fixed here, not read from LLM_REASONING_EFFORT: the gold thresholds were measured at `low`, and the
// effort is part of the cache key, so a different value in .env would silently measure something else.
const REASONING_EFFORT = 'low' as const;
const METRICS = fileURLToPath(new URL('out/metrics/1-clarify-empty.jsonl', ROOT));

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
const caseOf = (name: string) => (name.startsWith('C') ? 'mama-crm' : 'clinic');
const GERMAN = /[äöüß]|\b(welche|wie|und|der|wird|ist|nicht|oder|für)\b/i;
const minIssuesOf = (name: string): number => (name.startsWith('C') ? mamaCrmGold.minIssues : gold.minIssues);

/** Questions for the Solution Architect that carry three options and a recommended one among them, out of all questions asked. */
function optionShare(result: ClarifyResult): { complete: number; asked: number; share: number } {
  const asked = result.issues.filter((i) => i.question !== null);
  const complete = asked.filter((i) => i.options.length === 3 && i.recommended !== null && i.recommended < 3).length;
  return { complete, asked: asked.length, share: asked.length === 0 ? 1 : complete / asked.length };
}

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
      attempts: result.attempts,
      firstCall: result.firstAttempt.cached ? 'cache' : 'new',
      findings: count(result.findings, (f) => f.ruleId),
      G1: name.startsWith('C') ? '-' : hits(result, G1).length,
      N1: name.startsWith('C') ? '-' : hits(result, N1).length,
      options: `${optionShare(result).complete}/${optionShare(result).asked}`,
      recommended: count(result.issues.filter((i) => i.recommended !== null), (i) => String(i.recommended! + 1)),
      prompt: result.usage.promptTokens,
      completion: result.usage.completionTokens,
      reasoning: result.usage.reasoningTokens,
      ms: result.latencyMs,
    })),
  );
  // Empty rate at attempt 1: a first call replayed from the cache is not a new observation.
  mkdirSync(fileURLToPath(new URL('out/metrics/', ROOT)), { recursive: true });
  for (const { name, result } of runs) {
    const line = { at: stamp, run: name, case: caseOf(name), firstAttemptCached: result.firstAttempt.cached, emptyAtAttempt1: result.firstAttempt.empty, attempts: result.attempts, issues: result.issues.length, ok: result.ok };
    appendFileSync(METRICS, JSON.stringify(line) + '\n');
  }
  const newRuns = runs.filter((r) => !r.result.firstAttempt.cached);
  const all: { firstAttemptCached: boolean; emptyAtAttempt1: boolean }[] = existsSync(METRICS) ? readFileSync(METRICS, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const allNew = all.filter((l) => !l.firstAttemptCached);
  console.log(`Empty at attempt 1, new calls only: ${newRuns.filter((r) => r.result.firstAttempt.empty).length}/${newRuns.length} in this run (${runs.length - newRuns.length} runs replayed from cache); ${allNew.filter((l) => l.emptyAtAttempt1).length}/${allNew.length} cumulative in out/metrics/1-clarify-empty.jsonl`);
  console.log(`Empty after retry: ${runs.filter((r) => r.result.ok && r.result.issues.length === 0).length}/${runs.length}; below minIssues: ${runs.filter((r) => r.result.issues.length < minIssuesOf(r.name)).map((r) => r.name).join(', ') || 'none'}`);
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
      const result = await clarify(clinic, { artefactDir: artefactDir(`A-${sample}`), sample, reasoningEffort: REASONING_EFFORT, ...fresh });
      runs.push({ name: `A-${sample}`, result });
      results.push(result);
    }
    for (const result of results) {
      expect(result.ok).toBe(true);
      // No warning: in particular every question carries its three options and a recommendation.
      expect(result.findings.filter((f) => f.severity !== 'info')).toEqual([]);
      expect(result.issues.length).toBeGreaterThanOrEqual(gold.minIssues);
      expect(optionShare(result).share).toBe(1);
    }
    const g1 = results.filter((r) => hits(r, G1).length > 0).length;
    const n1 = results.filter((r) => hits(r, N1).length > 0).length;
    console.log(`A: G1 raised in ${g1}/${samples} runs (min ${gold.thresholds.mustRaiseMinHits}); N1 asked in ${n1}/${samples} runs (max ${gold.thresholds.alreadyInInputMaxHits})`);
    expect(g1).toBeGreaterThanOrEqual(gold.thresholds.mustRaiseMinHits);
    expect(n1).toBeLessThanOrEqual(gold.thresholds.alreadyInInputMaxHits);
  });

  it('B. clinic × 3 with the answered question: G1 is not asked again', async () => {
    const results: ClarifyResult[] = [];
    for (let sample = 0; sample < 3; sample += 1) {
      const result = await clarify(clinic, { artefactDir: artefactDir(`B-${sample}`), answered: answers.answers, sample, reasoningEffort: REASONING_EFFORT, ...fresh });
      runs.push({ name: `B-${sample}`, result });
      results.push(result);
    }
    const again = results.map((result, sample) => ({ run: `B-${sample}`, issues: hits(result, G1) })).filter((r) => r.issues.length > 0);
    if (again.length > 0) console.log(`B: issues matching G1:\n${JSON.stringify(again, null, 2)}`);
    for (const result of results) {
      expect(result.ok).toBe(true);
      expect(result.issues.length).toBeGreaterThanOrEqual(gold.minIssues);
      expect(optionShare(result).share).toBeGreaterThanOrEqual(gold.minOptionShare);
    }
    expect(again).toEqual([]);
  });

  it('C. mama-crm × 3: every call succeeds with at least minIssues issues, written in English', async () => {
    // No content gold for this case: only that the step runs and does not come back empty or cut short.
    const results: ClarifyResult[] = [];
    for (let sample = 0; sample < 3; sample += 1) {
      const result = await clarify(mamaCrm, { artefactDir: artefactDir(`C-${sample}`), sample, reasoningEffort: REASONING_EFFORT, ...fresh });
      runs.push({ name: `C-${sample}`, result });
      results.push(result);
    }
    for (const result of results) {
      expect(result.ok).toBe(true);
      expect(result.issues.length).toBeGreaterThanOrEqual(mamaCrmGold.minIssues);
      expect(optionShare(result).share).toBeGreaterThanOrEqual(mamaCrmGold.minOptionShare);
      // The input is English; every run of 15-16/11/2026 answered in German. A crude check, enough to catch that.
      for (const issue of result.issues) {
        for (const text of [issue.summary, issue.affects, issue.question ?? '', ...issue.options]) expect(text, issue.id).not.toMatch(GERMAN);
      }
    }
  });
});
