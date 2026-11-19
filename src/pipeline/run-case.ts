import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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
import { renderModel } from '../steps/8-render/step.js';
import { refine } from './refine.js';
import { toComponentModel } from './to-model.js';

// pnpm run-case <case> [--cache] [--phase all|clarify|build] [--run <id>] [--answers <file>]
// Chains steps 0-8 on live outputs: every step reads what the previous step produced in this run,
// not the gold fixture. Step 1 runs without answers; steps 2-7 get the answers file (default
// cases/<case>/answers.json) when it exists.
// --phase clarify runs steps 0-1 only, so the BA can answer step 1's questions (the UI does this);
// --phase build then runs steps 0 and 2-8 in the same run directory (--run) with those answers.
// summary.json is rewritten after every step, so a reader can follow the run while it goes.
// Steps 5-7 loop (pipeline/refine.ts): at most 2 restructure passes, each followed by steps 5-6 on the
// new revision. Step 8 draws the latest revision. Every call is new unless --cache is given.
// Artefacts: runs/<case>/<timestamp>/<step>/ (steps 5-7: <step>/rev-<n>/, n = revision the step looked at),
// plus model.json, diagram.puml and diagram.svg in the run directory.

const ROOT = new URL('../../', import.meta.url);
const REASONING_EFFORT = 'low' as const;
const PHASES = ['all', 'clarify', 'build'] as const;
type Phase = (typeof PHASES)[number];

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
  const valueOf = (flag: string) => {
    const at = args.indexOf(flag);
    return at === -1 ? undefined : args[at + 1];
  };
  const flagValues = new Set(['--phase', '--run', '--answers'].map(valueOf));
  const caseName = args.find((a) => !a.startsWith('--') && !flagValues.has(a));
  const phase = (valueOf('--phase') ?? 'all') as Phase;
  const runId = valueOf('--run') ?? new Date().toISOString().replace(/[:.]/g, '-');
  if (!caseName || !/^[\w-]+$/.test(caseName) || !PHASES.includes(phase) || !/^[\w-]+$/.test(runId)) {
    console.error('Usage: pnpm run-case <case> [--cache] [--phase all|clarify|build] [--run <id>] [--answers <file>]');
    return 2;
  }
  const useCache = args.includes('--cache');
  const caseFile = (name: string) => new URL(`cases/${caseName}/${name}`, ROOT);
  const answersFile = valueOf('--answers') ?? fileURLToPath(caseFile('answers.json'));
  const runDir = fileURLToPath(new URL(`runs/${caseName}/${runId}/`, ROOT));
  const dir = (step: string) => `${runDir}${step}`;
  const common = { reasoningEffort: REASONING_EFFORT, useCache };
  const rows: Row[] = [];
  const allFindings: { step: string; findings: Finding[] }[] = [];

  let loopSummary: { stopped: string; revision: number; openIssueIds: string[] } | null = null;
  // The build phase keeps the step 1 row the clarify phase wrote in this run directory.
  const summaryFile = `${runDir}summary.json`;
  const carried: Row[] = phase === 'build' && existsSync(summaryFile)
    ? (JSON.parse(readFileSync(summaryFile, 'utf8')).rows as Row[]).filter((r) => r.step === '1-clarify')
    : [];
  const startedAt = new Date().toISOString();
  const writeSummary = (status: 'running' | 'done' | 'failed') =>
    writeArtefact(runDir, 'summary.json', {
      case: caseName,
      phase,
      status,
      // Lets a reader (the UI server) tell a run still going from one whose process died.
      pid: process.pid,
      startedAt,
      ...(status === 'running' ? {} : { finishedAt: new Date().toISOString() }),
      useCache,
      reasoningEffort: REASONING_EFFORT,
      loop: loopSummary,
      rows,
    });
  const addRow = (row: Row) => {
    rows.push(row);
    writeSummary('running');
  };
  const finish = (code: number) => {
    console.table(rows);
    for (const { step, findings } of allFindings) {
      for (const f of findings) console.log(`  ${step} [${f.severity}] ${f.ruleId} ${f.path ?? ''}: ${f.message}`);
    }
    writeSummary(code === 0 ? 'done' : 'failed');
    console.log(runDir);
    return code;
  };
  writeSummary('running');

  // Step 0
  const raw: unknown = JSON.parse(readFileSync(caseFile('input.json'), 'utf8'));
  const step0 = validateInput(raw);
  writeArtefact(dir('0-input'), 'input.json', raw);
  writeArtefact(dir('0-input'), 'output.json', step0.input ?? null);
  writeArtefact(dir('0-input'), 'findings.json', step0.findings);
  allFindings.push({ step: '0-input', findings: step0.findings });
  addRow({ step: '0-input', ok: step0.ok, summary: step0.input ? `${step0.input.functional_requirements.length} FR` : '-', calls: 0, findings: countRules(step0.findings), prompt: 0, completion: 0, reasoning: null, ms: 0 });
  for (const row of carried) addRow(row);
  if (!step0.ok || !step0.input) return finish(1);
  const input = step0.input;

  const answered = existsSync(answersFile)
    ? AnsweredClarification.array().parse(JSON.parse(readFileSync(answersFile, 'utf8')).answers)
    : [];

  // Step 1: what the platform would ask the BA before any answer. The build phase reuses the
  // clarify phase's step 1 in the same run directory instead of asking again.
  if (phase !== 'build') {
    const step1 = await clarify(input, { artefactDir: dir('1-clarify'), ...common });
    allFindings.push({ step: '1-clarify', findings: step1.findings });
    const questions = step1.issues.filter((i) => i.question !== null);
    addRow({ step: '1-clarify', ok: step1.ok, summary: `${step1.issues.length} issues, ${questions.length} questions`, calls: step1.attempts, findings: countRules(step1.findings), ...usageCols(step1.usage, step1.latencyMs) });
    for (const i of step1.issues) console.log(`  ${i.id} [${i.kind}/${i.neededBy}] ${i.requirementIds.join(',') || '-'}: ${i.question ?? `(not asked) ${i.summary}`}`);
    if (!step1.ok) return finish(1);
    if (phase === 'clarify') return finish(0);
  }
  console.log(`  answers given to steps 2-7: ${answered.length} (${answersFile})`);

  // Step 2
  const step2 = await analyseWorkflows(input, { artefactDir: dir('2-workflows'), answered, ...common });
  allFindings.push({ step: '2-workflows', findings: step2.findings });
  const a = step2.output;
  addRow({ step: '2-workflows', ok: step2.ok, summary: `${a.operations.length} ops, ${a.workflows.length} wf, ${a.data.length} data, ${a.rules.length} rules`, calls: step2.calls, findings: countRules(step2.findings), ...usageCols(step2.usage, step2.latencyMs) });
  if (!step2.ok || a.operations.length === 0) return finish(1);

  // Step 3
  const step3 = await identifyComponents(input, a, { artefactDir: dir('3-components'), answered, ...common });
  allFindings.push({ step: '3-components', findings: step3.findings });
  const comps = step3.output.components;
  addRow({ step: '3-components', ok: step3.ok, summary: `${comps.length} comps, ${comps.reduce((n, c) => n + c.responsibilities.length, 0)} resp`, calls: step3.calls, findings: countRules(step3.findings), ...usageCols(step3.usage, step3.latencyMs) });
  if (!step3.ok || comps.length === 0) return finish(1);

  // Step 4
  const step4 = await mapRequirements(input, a, step3.output, { artefactDir: dir('4-mapping'), answered, ...common });
  allFindings.push({ step: '4-mapping', findings: step4.findings });
  const c = step4.output.coverage;
  addRow({ step: '4-mapping', ok: step4.ok, summary: `${c.mapped}/${c.targets} mapped, AC ${c.criterionCovered}/${c.criterionTargets} covered, ${c.unmapped} unmapped`, calls: step4.calls, findings: countRules(step4.findings), ...usageCols(step4.usage, step4.latencyMs) });

  if (!step4.ok) return finish(1);

  // Steps 5-7 and the loop back from 7 to 5-6 (pipeline/refine.ts).
  const loop = await refine(input, a, comps, step4.output, { runDir, answered, ...common, onRun: (run) => {
    const name = `${run.step}@rev${run.revision}`;
    allFindings.push({ step: name, findings: run.result.findings });
    let summary: string;
    if (run.step === '5-interactions') {
      const o = run.result.output;
      summary = `${o.relationships.length} rel, ${o.scenarios.length} scenarios, ${o.concerns.length} concerns`;
    } else if (run.step === '6-characteristics') {
      const o = run.result.output;
      summary = `${o.characteristics.length} needs, ${o.proposals.length} proposals`;
    } else {
      const o = run.result.output;
      summary = `-> rev ${o.model.revision}, ${o.changes.length} changes, ${o.issues.length - o.openIssueIds.length}/${o.issues.length} issues answered, ${o.model.components.length} comps`;
    }
    addRow({ step: name, ok: run.result.ok, summary, calls: run.result.calls, findings: countRules(run.result.findings), ...usageCols(run.result.usage, run.result.latencyMs) });
  } });
  loopSummary = { stopped: loop.stopped, revision: loop.model.revision, openIssueIds: loop.openIssueIds };
  console.log(`  loop stopped: ${loop.stopped} at revision ${loop.model.revision}; open issues: ${loop.openIssueIds.join(', ') || '-'}`);
  for (const q of loop.questions) console.log(`  question for the BA (${q.issueId}): ${q.question}`);

  // Step 8: no LLM.
  const model = toComponentModel(loop.model);
  writeArtefact(runDir, 'model.json', { revision: loop.model.revision, stopped: loop.stopped, openIssueIds: loop.openIssueIds, questions: loop.questions, ...model });
  writeArtefact(dir('8-render'), 'input.json', model);
  const step8 = await renderModel(model, { title: input.title });
  writeArtefact(dir('8-render'), 'findings.json', step8.findings);
  if (step8.puml !== undefined) writeFileSync(`${runDir}diagram.puml`, step8.puml);
  if (step8.svg !== undefined) writeFileSync(`${runDir}diagram.svg`, step8.svg);
  allFindings.push({ step: '8-render', findings: step8.findings });
  addRow({ step: '8-render', ok: step8.ok, summary: `${step8.displayed.componentIds.length} comps, ${step8.displayed.relationshipIds.length} rel drawn`, calls: 0, findings: countRules(step8.findings), prompt: 0, completion: 0, reasoning: null, ms: 0 });

  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, ms: t.ms + r.ms, tokens: t.tokens + r.prompt + r.completion }), { calls: 0, ms: 0, tokens: 0 });
  console.log(`total: ${total.calls} calls, ${Math.round(total.ms / 1000)} s of LLM time, ${total.tokens} tokens`);
  // A blocked loop still draws its latest revision, but the run is not a success.
  return finish(step8.ok && loop.stopped !== 'blocked' ? 0 : 1);
}

process.exitCode = await main();
