import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfigFromProcess } from '../llm/config.js';
import { MemoryRunStore } from '../store/memory-run-store.js';
import { runOf } from '../store/run-store.js';
import { runLlmReview } from './llm-review.js';

// Stage 4.4 review loop against the real local model (Ollama qwen3:4b from .env) on the clinic gold run.
// PowerShell:  $env:LIVE_LLM='1'; pnpm exec vitest run src/pipeline/llm-review.live.test.ts
// Bash:        LIVE_LLM=1 pnpm exec vitest run src/pipeline/llm-review.live.test.ts
// The artifact goes to out/live/10-llm-review/<timestamp>.json. Up to 4 fresh calls, never cached.
// What is asserted is structural only (IDs exist, the loop records every round); whether a finding
// is right stays a reviewer's call (entailment NOT_MEASURED).

const ROOT = new URL('../../', import.meta.url);
const gold = (name: string) => JSON.parse(readFileSync(new URL(`cases/clinic/gold/${name}.json`, ROOT), 'utf8'));

describe('LLM review loop · live', () => {
  it('reviews the clinic model and keeps only IDs that exist', async () => {
    const run = runOf(new MemoryRunStore(), 'clinic', 'live');
    await run.ensure();
    await run.writeJson('0-input/output.json', JSON.parse(readFileSync(new URL('cases/clinic/input.json', ROOT), 'utf8')));
    await run.writeJson('2-workflows/output.json', gold('2-workflows').analysis);
    await run.writeJson('4-mapping/output.json', gold('4-mapping').output);
    await run.writeJson('5-interactions/rev-0/output.json', gold('5-interactions').output);
    await run.writeJson('6-characteristics/rev-0/output.json', gold('6-characteristics').output);
    await run.writeJson('model.json', { revision: 0, stopped: 'no_issues', openIssueIds: [], ...gold('model') });

    const config = loadConfigFromProcess();
    const artifact = await runLlmReview({ root: fileURLToPath(ROOT), run, revision: 0, config, maxIterations: 4 });
    const dir = fileURLToPath(new URL('out/live/10-llm-review/', ROOT));
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}${artifact.callId}.json`, JSON.stringify(artifact, null, 2));

    console.log(`model ${artifact.model} · status ${artifact.status} · gate ${artifact.loop.gate} · stop ${artifact.loop.stopReason}`);
    for (const round of artifact.loop.iterations) {
      console.log(`  round ${round.index}: ${round.status} · score ${round.score} · ${round.findings} findings · ${(round.latencyMs / 1000).toFixed(1)} s`);
      for (const issue of round.issues) console.log(`    [${issue.level}] ${issue.code} ${issue.message}`);
    }
    for (const flag of artifact.inputGuard.flags) console.log(`  guard ${flag.severity} ${flag.code}: ${flag.message}`);

    expect(artifact.status).toBe('PROPOSED');
    expect(artifact.loop.iterations.length).toBeGreaterThanOrEqual(1);
    const ids = new Set(['R1', 'R2', 'R3', 'R4', 'R5']);
    for (const finding of artifact.findings) for (const id of finding.citedSourceIds) expect(ids.has(id)).toBe(true);
  }, 20 * 60_000);
});
