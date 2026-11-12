import { z } from 'zod';
import type { ChatMessage } from '../src/llm/structured.js';

// A throwaway measuring task, not a pipeline step: classify every requirement
// of a case into one of three categories. Used by the live smoke test and by
// eval/reasoning-effort.ts to measure record retention, cost and stability.

export const CATEGORIES = ['data', 'process', 'integration'] as const;

export interface ClassifyTask {
  ids: string[];
  schema: z.ZodType;
  messages: ChatMessage[];
}

/** `input` is a parsed cases/<case>/input.json. */
export function buildClassifyTask(input: any): ClassifyTask {
  const requirements: { id: string; text: string }[] = [
    ...input.functional_requirements,
    ...input.non_functional_requirements,
    ...input.constraints,
  ].map((r: any) => ({ id: r.id, text: r.text }));
  const ids = requirements.map((r) => r.id);
  return {
    ids,
    schema: z.strictObject({
      items: z.array(z.strictObject({ id: z.enum(ids as [string, ...string[]]), category: z.enum(CATEGORIES) })),
    }),
    messages: [
      { role: 'system', content: 'You classify software requirements. Answer with JSON only, following the given schema.' },
      {
        role: 'user',
        content:
          'Classify every requirement below into exactly one category:\n' +
          '- data: mainly about what information is stored, its quality, retention or protection\n' +
          '- process: mainly about business behaviour, workflow, rules or operation of the platform\n' +
          '- integration: mainly about exchanging data with external parties, formats, channels or interfaces\n' +
          'Return exactly one item per requirement id, each id once.\n\n' +
          requirements.map((r) => `${r.id}: ${r.text}`).join('\n'),
      },
    ],
  };
}

export interface ClassificationSummary {
  /** Number of items returned, valid or not. */
  records: number;
  missingIds: string[];
  repeatedIds: string[];
  idsOutsideEnum: string[];
  /** id → category; for a repeated id the first label wins. */
  labels: Record<string, string>;
}

/** `data` is the unvalidated object returned by callStructured (or undefined when the call failed). */
export function summarizeClassification(ids: string[], data: unknown): ClassificationSummary {
  const items: unknown[] = Array.isArray((data as any)?.items) ? (data as any).items : [];
  const known = new Set(ids);
  const labels: Record<string, string> = {};
  const repeated = new Set<string>();
  const outside = new Set<string>();
  for (const item of items) {
    const id = (item as any)?.id;
    if (typeof id !== 'string') continue;
    if (!known.has(id)) outside.add(id);
    else if (Object.hasOwn(labels, id)) repeated.add(id);
    else labels[id] = String((item as any).category);
  }
  return {
    records: items.length,
    missingIds: ids.filter((id) => !Object.hasOwn(labels, id)),
    repeatedIds: [...repeated],
    idsOutsideEnum: [...outside],
    labels,
  };
}

/** Share of all `ids` that both runs labelled, with the same label. */
export function agreement(ids: string[], a: Record<string, string>, b: Record<string, string>): number {
  const same = ids.filter((id) => Object.hasOwn(a, id) && Object.hasOwn(b, id) && a[id] === b[id]).length;
  return ids.length === 0 ? 1 : same / ids.length;
}

export function agreementMatrix(ids: string[], runs: Record<string, string>[]): number[][] {
  return runs.map((a) => runs.map((b) => agreement(ids, a, b)));
}
