import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { currentRevision, revisionMapping } from '../src/pipeline/revision-artefacts.js';
import { openRunStore } from '../src/store/pg-run-store.js';
import { runOf, type RunHandle } from '../src/store/run-store.js';
import { type ClarifyGold, type PipelineArtefacts, type PipelineMetrics, pipelineMetrics } from './pipeline-metrics.js';

// pnpm tsx eval/pipeline-report.ts [<case>/<run id> ...]
// Reads runs carried through stages 4.2–4.8 (pnpm run-case, then eval/pipeline-carry.ts) from the run store,
// prints a Markdown table with one column per run, and writes it with the metrics as JSON to
// out/eval/pipeline/<timestamp>/{report.md,metrics.json}. No LLM call.
// Default runs: eval-<case>-2026-12-05 of clinic, mama-crm and biking2.

const ROOT = new URL('../', import.meta.url);
const DEFAULT_RUNS = ['clinic', 'mama-crm', 'biking2'].map((c) => `${c}/eval-${c}-2026-12-05`);

async function load(run: RunHandle): Promise<PipelineArtefacts> {
  const revision = await currentRevision(run);
  const rev = revision ?? 0;
  const q = `11-quantum/rev-${rev}`;
  const selection = await run.json(`${q}/selection.json`);
  const rounds = (await run.json<{ rounds?: unknown[] }>(`${q}/rounds.json`))?.rounds?.length ?? 0;
  const round = selection?.round ?? (rounds || 1);
  const cached = (await run.ending('raw.json')).filter((a) => a.kind === 'json' && (a.value as { cached?: unknown })?.cached === true).map((a) => a.path);
  return {
    caseName: run.caseName,
    runId: run.runId,
    summary: await run.summary(),
    input: await run.json('0-input/output.json'),
    clarify: await run.json('1-clarify/output.json'),
    workflows: await run.json('2-workflows/output.json'),
    mapping: await run.json('4-mapping/output.json'),
    finalMapping: revision === null ? null : await revisionMapping(run, revision),
    model: await run.json('model.json'),
    reviews: await run.json('9-review/reviews.json'),
    quantum: {
      rounds,
      proposal: await run.json(`${q}/proposal.json`),
      analysis: await run.json(`${q}/round-${round}/analysis.json`),
      options: await run.json(`${q}/round-${round}/options.json`),
      selection,
    },
    style: { output: await run.json(`12-style/rev-${rev}/output.json`), decisions: await run.json(`12-style/rev-${rev}/decisions.json`) },
    integration: {
      output: await run.json(`13-integration/rev-${rev}/output.json`),
      findings: await run.json(`13-integration/rev-${rev}/findings.json`),
      decisions: await run.json(`13-integration/rev-${rev}/decisions.json`),
    },
    deployment: {
      state: await run.json(`14-deployment/rev-${rev}/state.json`),
      model: await run.json(`14-deployment/rev-${rev}/model.json`),
      findings: await run.json(`14-deployment/rev-${rev}/findings.json`),
      decisions: await run.json(`14-deployment/rev-${rev}/decisions.json`),
    },
    carry: await run.json('eval/carry.json'),
    cachedRaw: cached,
  };
}

function goldOf(caseName: string): ClarifyGold | null {
  const file = fileURLToPath(new URL(`cases/${caseName}/gold/1-clarify.json`, ROOT));
  if (!existsSync(file)) return null;
  const g = JSON.parse(readFileSync(file, 'utf8'));
  return Array.isArray(g.mustRaise) ? { mustRaise: g.mustRaise, alreadyInInput: g.alreadyInInput ?? [] } : null;
}

// ------------------------------------------------------------------ formatting

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)} %`);
const dist = (c: Record<string, number> | null | undefined) =>
  !c || Object.keys(c).length === 0 ? '–' : Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`).join(' · ');
const num = (v: number | null | undefined) => (v === null || v === undefined ? '–' : String(v));
type Coverage = NonNullable<PipelineMetrics['coverageFinal']>['criteria'];
const coverage = (c: Coverage | undefined, systemWide = false) =>
  !c || c.targets === 0 ? 'none in input' : `${pct(c.coveredShare)} · ${c.partial}${systemWide ? ` · ${c.systemWide}` : ''} · ${pct(c.mappedShare)}`;
const cost = (m: PipelineMetrics, stage: string) => {
  const c = m.cost[stage];
  if (!c || c.calls === 0) return '–';
  return `${c.calls}${c.cached ? ` (${c.cached} replayed)` : ''} · ${Math.round(c.tokens / 1000)}k · ${Math.round(c.seconds)} s`;
};

export const ROWS: [string, (m: PipelineMetrics) => string][] = [
  ['Run id', (m) => `\`${m.runId}\``],
  ['Requirements FR / NFR / constraints', (m) => (m.requirements ? `${m.requirements.fr} / ${m.requirements.nfr} / ${m.requirements.constraints}` : '–')],
  ['Acceptance criteria', (m) => num(m.requirements?.acceptanceCriteria)],
  ['4.2 issues / questions to the Solution Architect', (m) => (m.questions ? `${m.questions.issues} / ${m.questions.questions}` : '–')],
  ['4.2 questions by need', (m) => dist(m.questions?.neededBy)],
  ['4.2 gold: must-raise hit · questions on what the input says', (m) => (m.questions?.gold ? `${m.questions.gold.mustRaiseHit}/${m.questions.gold.mustRaise} · ${m.questions.gold.alreadyInInputAsked}` : 'no gold')],
  ['Acceptance criteria after step 4: covered · partial · mapped', (m) => coverage(m.coverageStep4?.criteria)],
  ['Acceptance criteria, final revision: covered · partial · mapped', (m) => coverage(m.coverageFinal?.criteria)],
  ['Requirements, final revision: covered · partial · system-wide · mapped', (m) => coverage(m.coverageFinal?.requirements, true)],
  ['Components (+ external systems) · responsibilities', (m) => (m.model ? `${m.model.components} (+${m.model.externalSystems}) · ${m.model.responsibilities}` : '–')],
  ['Relationships · without source requirement', (m) => (m.model ? `${m.model.relationships} · ${m.model.unsupportedRelationships} (${pct(m.model.unsupportedShare)})` : '–')],
  ['Relationship basis', (m) => dist(m.model?.relationshipBasis)],
  ['`unknown` share (responsibilities + relationships)', (m) => pct(m.model?.unknownShare)],
  ['Final revision · loop stop · open issues · open questions', (m) => (m.model ? `${m.model.revision} · ${m.model.stopped} · ${m.model.openIssues} · ${m.model.openQuestions}` : '–')],
  ['Relationship modes', (m) => dist(m.model?.modes)],
  ['Data policies (step 2)', (m) => dist(m.dataPolicy)],
  ['4.4 Human Review (scripted)', (m) => (m.review ? `${m.review.decision} rev ${m.review.revision}` : '–')],
  ['4.5 components · edges · stores', (m) => (m.quantum ? `${m.quantum.components} · ${m.quantum.edges} · ${m.quantum.stores}` : '–')],
  ['4.5 search · feasible · frontier', (m) => (m.quantum ? `${m.quantum.searchStatus} · ${num(m.quantum.feasible)} · ${m.quantum.frontier}` : '–')],
  ['4.5 LLM partitions proposed · valid · agreeing (leader?)', (m) => {
    const p = m.quantum?.llmPartitions;
    return p ? `${p.proposed} · ${p.valid} · ${p.agreeing} (${p.agreesWithLeader ? 'yes' : 'no'})` : '–';
  }],
  ['4.5 LLM count proposals · capped by guard', (m) => (m.quantum ? `${m.quantum.countProposals.join(', ') || '–'} · ${m.quantum.guardCapped}` : '–')],
  ['4.5 confirmed quanta (option, guard)', (m) => (m.quantum?.confirmed ? `${m.quantum.confirmed.k} (${m.quantum.confirmed.option ?? 'leader'}, ${m.quantum.confirmed.guard})` : '–')],
  ['4.6 state · top L1 · required cards', (m) => (m.style ? `${m.style.state} · ${m.style.top ?? '–'} · ${m.style.requiredCards}` : '–')],
  ['4.6 decision (scripted)', (m) => (m.style?.decision ? `${m.style.decision.decision}${m.style.decision.l1 ? ` ${m.style.decision.l1}` : ''}` : '–')],
  ['4.7 connectors', (m) => (m.integration ? `${m.integration.connectors} (${dist(m.integration.connectorKinds)})` : '–')],
  ['4.7 findings by family', (m) => dist(m.integration?.findingsByFamily)],
  ['4.7 findings by severity', (m) => dist(m.integration?.findingsBySeverity)],
  ['4.7 reflexion convergent · divergent · absent', (m) => (m.integration ? `${m.integration.reflexion.convergent} · ${m.integration.reflexion.divergent} · ${m.integration.reflexion.absent}` : '–')],
  ['4.7 obligations · placed (assigned or deployment)', (m) => (m.integration ? `${m.integration.obligations} · ${pct(m.integration.obligationCoverage)} (${dist(m.integration.obligationStatus)})` : '–')],
  ['4.7 decision (scripted)', (m) => (m.integration?.decision ? `${m.integration.decision.decision}${m.integration.decision.provisional ? ' (provisional)' : ''}` : '–')],
  ['4.8 facts by kind', (m) => (m.deployment ? `${m.deployment.facts}: ${dist(m.deployment.factKinds)}` : '–')],
  ['4.8 fact basis', (m) => dist(m.deployment?.factBasis)],
  ['4.8 nodes · artifacts · paths', (m) => (m.deployment ? `${m.deployment.nodes} · ${m.deployment.artifacts} · ${m.deployment.paths}` : '–')],
  ['4.8 node kinds', (m) => dist(m.deployment?.nodeKinds)],
  ['4.8 findings by rule', (m) => dist(m.deployment?.findingsByRule)],
  ['4.8 explicit nodes · explicit deployments', (m) => (m.deployment ? `${pct(m.deployment.explicitNodes)} · ${pct(m.deployment.explicitDeployments)}` : '–')],
  ['4.8 decision (scripted)', (m) => (m.deployment?.decision ? `${m.deployment.decision.decision}${m.deployment.decision.provisional ? ' (provisional)' : ''}` : '–')],
  ['Stages refused', (m) => m.stages.filter((s) => !s.ok).map((s) => s.stage).join(', ') || (m.stages.length ? 'none' : 'not carried')],
  ['LLM 4.2: calls · tokens · seconds', (m) => cost(m, '4.2')],
  ['LLM 4.3 (steps 2–7)', (m) => cost(m, '4.3')],
  ['LLM 4.5 (partitions, count)', (m) => cost(m, '4.5')],
  ['LLM 4.8 (facts)', (m) => cost(m, '4.8')],
  ['LLM total', (m) => cost(m, 'total')],
];

export function toTable(metrics: PipelineMetrics[]): string {
  const cell = (s: string) => s.replaceAll('|', '\\|');
  const head = `| | ${metrics.map((m) => `\`${m.caseName}\``).join(' | ')} |`;
  const rule = `|---|${metrics.map(() => ':---:').join('|')}|`;
  return [head, rule, ...ROWS.map(([label, f]) => `| ${label} | ${metrics.map((m) => cell(f(m))).join(' | ')} |`)].join('\n');
}

async function main(): Promise<number> {
  const given = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const ids = (given.length ? given : DEFAULT_RUNS).map((s) => s.split('/') as [string, string]);
  process.chdir(fileURLToPath(ROOT));
  const store = await openRunStore();
  const metrics: PipelineMetrics[] = [];
  try {
    for (const [caseName, runId] of ids) {
      const run = runOf(store, caseName, runId);
      if (!(await run.exists())) {
        console.error(`No run ${caseName}/${runId}; left out.`);
        continue;
      }
      metrics.push(pipelineMetrics(await load(run), goldOf(caseName)));
    }
  } finally {
    await store.close();
  }
  if (metrics.length === 0) return 1;
  const notes = metrics.flatMap((m) => m.stages.filter((s) => !s.ok).map((s) => `- \`${m.caseName}\` ${s.stage}: ${s.note}`));
  const md = [toTable(metrics), ...(notes.length ? ['', 'Refused stages:', '', ...notes] : [])].join('\n');
  console.log(md);
  const dir = fileURLToPath(new URL(`out/eval/pipeline/${new Date().toISOString().replace(/[:.]/g, '-')}/`, ROOT));
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}report.md`, md + '\n');
  writeFileSync(`${dir}metrics.json`, JSON.stringify(metrics, null, 2) + '\n');
  console.log(`\n${dir}report.md`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main();
