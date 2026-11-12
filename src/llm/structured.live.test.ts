import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildClassifyTask, CATEGORIES, summarizeClassification } from '../../eval/classify-task.js';
import { callStructured } from './structured.js';

// Smoke test of the wrapper against the real provider: exactly 2 calls, no cache.
// Run with `pnpm test:live`. Artefacts go to runs/_smoke/<timestamp>/.

const ROOT = new URL('../../', import.meta.url);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const artefactDir = (name: string) => fileURLToPath(new URL(`runs/_smoke/${stamp}/${name}`, ROOT));
const readCase = (name: string): any => JSON.parse(readFileSync(new URL(`cases/${name}/input.json`, ROOT), 'utf8'));
const allRequirements = (input: any): { id: string; text: string }[] =>
  [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r: any) => ({ id: r.id, text: r.text }));

describe('llm callStructured (live)', { timeout: 15 * 60_000 }, () => {
  it('A. small schema with a 3-value enum', async () => {
    const requirements = allRequirements(readCase('clinic')).slice(0, 3);
    const ids = requirements.map((r) => r.id) as [string, ...string[]];
    const schema = z.strictObject({ items: z.array(z.strictObject({ id: z.enum(ids), label: z.string() })) });

    const result = await callStructured({
      step: 'smoke',
      name: 'A-label',
      schema,
      messages: [
        { role: 'system', content: 'You label software requirements. Answer with JSON only, following the given schema.' },
        {
          role: 'user',
          content:
            'Give each requirement below a label of at most five words, in the language of the requirement. Return one item per requirement.\n\n' +
            requirements.map((r) => `${r.id}: ${r.text}`).join('\n'),
        },
      ],
      artefactDir: artefactDir('A'),
      useCache: false,
    });

    console.log('A', JSON.stringify({ ok: result.ok, findings: result.findings, usage: result.usage, latencyMs: result.latencyMs, attempts: result.attempts, data: result.data }, null, 2));
    expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
    expect(result.ok).toBe(true);
    const items = result.data!.items as { id: string; label: string }[];
    expect(Array.isArray(items)).toBe(true);
    for (const item of items) expect(ids).toContain(item.id);
  });

  it('B. real-size dynamic enum: 51 requirement ids, 3 labels', async () => {
    const task = buildClassifyTask(readCase('mama-crm'));
    expect(task.ids).toHaveLength(51);

    const result = await callStructured({
      step: 'smoke',
      name: 'B-classify',
      schema: task.schema,
      messages: task.messages,
      artefactDir: artefactDir('B'),
      useCache: false,
    });

    const { labels, ...summary } = summarizeClassification(task.ids, result.data);
    console.log(
      'B',
      JSON.stringify(
        {
          ok: result.ok,
          findings: result.findings,
          ...summary,
          categories: Object.fromEntries(CATEGORIES.map((c) => [c, Object.values(labels).filter((l) => l === c).length])),
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          reasoningTokens: result.usage.reasoningTokens,
          cachedTokens: result.usage.cachedTokens,
          latencyMs: result.latencyMs,
          attempts: result.attempts,
        },
        null,
        2,
      ),
    );
    // Missing or repeated ids are data for later steps, not a failure of the wrapper.
    expect(result.findings.filter((f) => f.severity === 'blocking')).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
