import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REASONING_EFFORTS, type ReasoningEffort } from '../src/llm/config.js';
import { callStructured } from '../src/llm/structured.js';
import { agreementMatrix, buildClassifyTask, summarizeClassification } from './classify-task.js';

// tsx eval/reasoning-effort.ts <effort> <samples> [<effort> <samples> ...]
// Runs the classify task on cases/mama-crm once per (effort, sample), with
// sample 0..n-1, and writes runs/_eval/reasoning-effort/<timestamp>/summary.json.
// Several pairs in one invocation give one label-agreement matrix across efforts.

const ROOT = new URL('../', import.meta.url);

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const plan: { effort: ReasoningEffort; sample: number }[] = [];
  for (let i = 0; i < args.length; i += 2) {
    const effort = args[i] as ReasoningEffort;
    const samples = Number(args[i + 1]);
    if (!REASONING_EFFORTS.includes(effort) || !Number.isInteger(samples) || samples < 1) {
      console.error(`Usage: tsx eval/reasoning-effort.ts <${REASONING_EFFORTS.join('|')}> <samples> [<effort> <samples> ...]`);
      return 2;
    }
    for (let sample = 0; sample < samples; sample += 1) plan.push({ effort, sample });
  }
  if (plan.length === 0) {
    console.error(`Usage: tsx eval/reasoning-effort.ts <${REASONING_EFFORTS.join('|')}> <samples> [<effort> <samples> ...]`);
    return 2;
  }

  const task = buildClassifyTask(JSON.parse(readFileSync(new URL('cases/mama-crm/input.json', ROOT), 'utf8')));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = fileURLToPath(new URL(`runs/_eval/reasoning-effort/${stamp}/`, ROOT));
  mkdirSync(outDir, { recursive: true });

  const rows = [];
  const labels: Record<string, string>[] = [];
  for (const { effort, sample } of plan) {
    const result = await callStructured({
      step: 'eval',
      name: 'classify',
      schema: task.schema,
      messages: task.messages,
      artefactDir: `${outDir}${effort}-${sample}`,
      sample,
      reasoningEffort: effort,
    });
    const summary = summarizeClassification(task.ids, result.data);
    labels.push(summary.labels);
    const row = {
      effort,
      sample,
      ok: result.ok,
      cached: result.cached,
      attempts: result.attempts,
      records: summary.records,
      missingIds: summary.missingIds,
      repeatedIds: summary.repeatedIds,
      idsOutsideEnum: summary.idsOutsideEnum,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
      reasoningTokens: result.usage.reasoningTokens,
      latencyMs: result.latencyMs,
      findings: result.findings.map((f) => f.ruleId),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  }

  const runs = plan.map((p) => `${p.effort}-${p.sample}`);
  const matrix = agreementMatrix(task.ids, labels);
  const summaryPath = `${outDir}summary.json`;
  writeFileSync(
    summaryPath,
    JSON.stringify({ case: 'mama-crm', ids: task.ids.length, rows, agreement: { runs, matrix }, labels: Object.fromEntries(runs.map((r, i) => [r, labels[i]])) }, null, 2) + '\n',
  );
  console.log('agreement (share of ids with the same label):');
  console.log(['', ...runs].join('\t'));
  matrix.forEach((line, i) => console.log([runs[i], ...line.map((v) => v.toFixed(3))].join('\t')));
  console.log(summaryPath);
  return rows.every((r) => r.ok) ? 0 : 1;
}

process.exitCode = await main();
