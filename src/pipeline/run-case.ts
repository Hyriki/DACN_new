import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AnsweredClarification } from '../contracts/clarification.js';
import type { Finding } from '../contracts/finding.js';
import { writeArtefact } from '../core/artefacts.js';
import type { Usage } from '../llm/structured.js';
import { validateInput } from '../steps/0-input/step.js';
import { clarify } from '../steps/1-clarify/step.js';
import { analyseWorkflows } from '../steps/2-workflows/step.js';
import { identifyComponents } from '../steps/3-components/step.js';
import { mapRequirements } from '../steps/4-mapping/step.js';

// pnpm run-case <case> [--cache]
// Chains steps 0-4 on live outputs: every step reads what the previous step produced in this run,
// not the gold fixture. Step 1 runs without answers; steps 2-4 get cases/<case>/answers.json when it exists.
// Every call is new unless --cache is given. Artefacts: runs/<case>/<timestamp>/<step>/.

const ROOT = new URL('../../', import.meta.url);
const REASONING_EFFORT = 'low' as const;

interface Row {
  step: string;
  ok: boolean;
  summary: string;
  calls: number;
  findings: string;
  prompt: number;
  completion: number;
  reasoning: number | null;
  ms: number;
}

const countRules = (findings: Finding[]) => {
  const counts: Record<string, number> = {};
  for (const f of findings) counts[`${f.severity}:${f.ruleId}`] = (counts[`${f.severity}:${f.ruleId}`] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ') || '-';
};

const usageCols = (usage: Usage, ms: number) => ({
  prompt: usage.promptTokens,
  completion: usage.completionTokens,
  reasoning: usage.reasoningTokens,
  ms,
});

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const caseName = args.find((a) => !a.startsWith('--'));
  if (!caseName || !/^[\w-]+$/.test(caseName)) {
    console.error('Usage: pnpm run-case <case> [--cache]');
    return 2;
  }
  const useCache = args.includes('--cache');
  const caseFile = (name: string) => new URL(`cases/${caseName}/${name}`, ROOT);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = fileURLToPath(new URL(`runs/${caseName}/${stamp}/`, ROOT));
  const dir = (step: string) => `${runDir}${step}`;
  const common = { reasoningEffort: REASONING_EFFORT, useCache };
  const rows: Row[] = [];
  const allFindings: { step: string; findings: Finding[] }[] = [];

  const finish = (code: number) => {
    console.table(rows);
    for (const { step, findings } of allFindings) {
      for (const f of findings) console.log(`  ${step} [${f.severity}] ${f.ruleId} ${f.path ?? ''}: ${f.message}`);
    }
    writeArtefact(runDir, 'summary.json', { case: caseName, useCache, reasoningEffort: REASONING_EFFORT, rows });
    console.log(runDir);
    return code;
  };

  // Step 0
  const raw: unknown = JSON.parse(readFileSync(caseFile('input.json'), 'utf8'));
  const step0 = validateInput(raw);
  writeArtefact(dir('0-input'), 'input.json', raw);
  writeArtefact(dir('0-input'), 'output.json', step0.input ?? null);
  writeArtefact(dir('0-input'), 'findings.json', step0.findings);
  allFindings.push({ step: '0-input', findings: step0.findings });
  rows.push({ step: '0-input', ok: step0.ok, summary: step0.input ? `${step0.input.functional_requirements.length} FR` : '-', calls: 0, findings: countRules(step0.findings), prompt: 0, completion: 0, reasoning: null, ms: 0 });
  if (!step0.ok || !step0.input) return finish(1);
  const input = step0.input;

  const answered = existsSync(caseFile('answers.json'))
    ? AnsweredClarification.array().parse(JSON.parse(readFileSync(caseFile('answers.json'), 'utf8')).answers)
    : [];

  // Step 1: what the platform would ask the BA before any answer.
  const step1 = await clarify(input, { artefactDir: dir('1-clarify'), ...common });
  allFindings.push({ step: '1-clarify', findings: step1.findings });
  const questions = step1.issues.filter((i) => i.question !== null);
  rows.push({ step: '1-clarify', ok: step1.ok, summary: `${step1.issues.length} issues, ${questions.length} questions`, calls: step1.attempts, findings: countRules(step1.findings), ...usageCols(step1.usage, step1.latencyMs) });
  for (const i of step1.issues) console.log(`  ${i.id} [${i.kind}/${i.neededBy}] ${i.requirementIds.join(',') || '-'}: ${i.question ?? `(not asked) ${i.summary}`}`);
  console.log(`  answers given to steps 2-4: ${answered.length}`);
  if (!step1.ok) return finish(1);

  // Step 2
  const step2 = await analyseWorkflows(input, { artefactDir: dir('2-workflows'), answered, ...common });
  allFindings.push({ step: '2-workflows', findings: step2.findings });
  const a = step2.output;
  rows.push({ step: '2-workflows', ok: step2.ok, summary: `${a.operations.length} ops, ${a.workflows.length} wf, ${a.data.length} data, ${a.rules.length} rules`, calls: step2.calls, findings: countRules(step2.findings), ...usageCols(step2.usage, step2.latencyMs) });
  if (!step2.ok || a.operations.length === 0) return finish(1);

  // Step 3
  const step3 = await identifyComponents(input, a, { artefactDir: dir('3-components'), answered, ...common });
  allFindings.push({ step: '3-components', findings: step3.findings });
  const comps = step3.output.components;
  rows.push({ step: '3-components', ok: step3.ok, summary: `${comps.length} comps, ${comps.reduce((n, c) => n + c.responsibilities.length, 0)} resp`, calls: step3.calls, findings: countRules(step3.findings), ...usageCols(step3.usage, step3.latencyMs) });
  if (!step3.ok || comps.length === 0) return finish(1);

  // Step 4
  const step4 = await mapRequirements(input, a, step3.output, { artefactDir: dir('4-mapping'), answered, ...common });
  allFindings.push({ step: '4-mapping', findings: step4.findings });
  const c = step4.output.coverage;
  rows.push({ step: '4-mapping', ok: step4.ok, summary: `${c.mapped}/${c.targets} mapped, AC ${c.criterionCovered}/${c.criterionTargets} covered, ${c.unmapped} unmapped`, calls: step4.calls, findings: countRules(step4.findings), ...usageCols(step4.usage, step4.latencyMs) });

  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
  console.log(`total: ${total.calls} calls, ${Math.round(total.ms / 1000)} s of LLM time, ${total.tokens} tokens`);
  return finish(step4.ok ? 0 : 1);
}

process.exitCode = await main();
