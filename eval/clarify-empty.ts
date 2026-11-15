import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SystemInput } from '../src/contracts/input.js';
import { postChat } from '../src/llm/client.js';
import { loadConfigFromProcess } from '../src/llm/config.js';
import { parseContent } from '../src/llm/json.js';
import { toProviderSchema } from '../src/llm/schema.js';
import { buildLlmSchema } from '../src/steps/1-clarify/contract.js';
import { buildMessages } from '../src/steps/1-clarify/prompt.js';

// tsx eval/clarify-empty.ts [calls per arm, default 10] [--answered] [arm ...]
// Diagnoses the empty `{"issues":[]}` answers of step 1 on cases/clinic (current prompt; with
// --answered the questions of cases/clinic/answers.json are in the prompt, as in live run B).
// Each arm differs from E0 in one thing:
//   E0  baseline: json_schema response_format, configured reasoning effort
//   E1  no response_format; the JSON Schema is appended to the system message
//   E2  reasoning_effort "medium"
//   E3  the system message without the sentence that allows an empty list
// Calls the provider directly, one request at a time (no cache, no step code after the call) and
// writes every response to runs/_eval/clarify-empty/<timestamp>/.

const ROOT = new URL('../', import.meta.url);
const ARMS = ['E0', 'E1', 'E2', 'E3'] as const;
const EMPTY_LIST_SENTENCE = '\n- An empty list is a valid answer when there is nothing to raise.';
type Arm = (typeof ARMS)[number];

interface Row {
  arm: Arm;
  call: number;
  status: number | null;
  finishReason: string | null;
  /** null when the content was not a JSON object with an `issues` array. */
  issues: number | null;
  reasoningChars: number;
  promptTokens: number | null;
  completionTokens: number | null;
  reasoningTokens: number | null;
  ms: number;
  error: string | null;
}

const mean = (values: number[]) => (values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length));

async function main(): Promise<number> {
  const answered = process.argv.includes('--answered');
  const args = process.argv.slice(2).filter((a) => a !== '--answered');
  const calls = Number(args[0] ?? 10);
  const arms = (args.length > 1 ? args.slice(1) : [...ARMS]) as Arm[];
  if (!Number.isInteger(calls) || calls < 1 || arms.some((a) => !ARMS.includes(a))) {
    console.error(`Usage: tsx eval/clarify-empty.ts [calls per arm] [--answered] [${ARMS.join('|')} ...]`);
    return 2;
  }

  const config = loadConfigFromProcess();
  const input = SystemInput.parse(JSON.parse(readFileSync(new URL('cases/clinic/input.json', ROOT), 'utf8')));
  const ids = [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints].map((r) => r.id);
  const schema = toProviderSchema(buildLlmSchema(ids));
  const answers = answered ? JSON.parse(readFileSync(new URL('cases/clinic/answers.json', ROOT), 'utf8')).answers : [];
  const messages = buildMessages(input, answers);
  const system = messages.find((m) => m.role === 'system')!.content;
  if (!system.includes(EMPTY_LIST_SENTENCE)) throw new Error('Arm E3: the sentence to remove is no longer in the system message of 1-clarify.');
  const withoutEmptyListSentence = messages.map((m) => (m.role === 'system' ? { ...m, content: m.content.replace(EMPTY_LIST_SENTENCE, '') } : m));
  const outDir = fileURLToPath(new URL(`runs/_eval/clarify-empty/${new Date().toISOString().replace(/[:.]/g, '-')}/`, ROOT));
  mkdirSync(outDir, { recursive: true });

  function body(arm: Arm): unknown {
    const effort = arm === 'E2' ? 'medium' : config.reasoningEffort;
    const withSchemaInPrompt = messages.map((m) =>
      m.role === 'system' ? { ...m, content: `${m.content}\n\nReturn one JSON object that conforms to this JSON Schema:\n${JSON.stringify(schema, null, 2)}` } : m,
    );
    return {
      model: config.model,
      messages: arm === 'E1' ? withSchemaInPrompt : arm === 'E3' ? withoutEmptyListSentence : messages,
      ...(arm === 'E1' ? {} : { response_format: { type: 'json_schema', json_schema: { name: '1-clarify_issues', strict: true, schema } } }),
      max_completion_tokens: config.maxOutputTokens,
      ...(effort === null ? {} : { reasoning_effort: effort }),
    };
  }

  async function one(arm: Arm, call: number): Promise<Row> {
    const row: Row = { arm, call, status: null, finishReason: null, issues: null, reasoningChars: 0, promptTokens: null, completionTokens: null, reasoningTokens: null, ms: 0, error: null };
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
      const outcome = await postChat({ baseUrl: config.baseUrl, apiKey: config.apiKey, body: body(arm), timeoutMs: config.timeoutMs, fetch });
      row.ms = outcome.ms;
      if (outcome.kind !== 'response') {
        row.error = outcome.kind;
        continue;
      }
      row.status = outcome.status;
      writeFileSync(`${outDir}${arm}-${call}.json`, JSON.stringify({ status: outcome.status, body: outcome.body, ms: outcome.ms }, null, 2) + '\n');
      if (outcome.status !== 200) {
        row.error = outcome.body.slice(0, 300);
        if (outcome.status === 429 || outcome.status >= 500) continue;
        return row;
      }
      const json = JSON.parse(outcome.body);
      const choice = json.choices?.[0];
      const parsed = parseContent(String(choice?.message?.content ?? ''));
      row.error = null;
      row.finishReason = choice?.finish_reason ?? null;
      row.issues = Array.isArray(parsed.data?.issues) ? parsed.data.issues.length : null;
      row.reasoningChars = String(choice?.message?.reasoning_content ?? '').length;
      row.promptTokens = json.usage?.prompt_tokens ?? null;
      row.completionTokens = json.usage?.completion_tokens ?? null;
      row.reasoningTokens = json.usage?.completion_tokens_details?.reasoning_tokens ?? null;
      return row;
    }
    return row;
  }

  // One request at a time (the account allows a concurrency of 1), arms interleaved
  // so that no arm sits alone in one stretch of time.
  const rows: Row[] = [];
  const rejected = new Set<Arm>();
  for (let call = 0; call < calls; call += 1) {
    for (const arm of arms) {
      if (rejected.has(arm)) continue;
      const row = await one(arm, call);
      rows.push(row);
      console.log(JSON.stringify(row));
      // A request the provider rejects outright will be rejected every time.
      if (row.status !== null && row.status >= 400 && row.status < 500 && row.status !== 429) rejected.add(arm);
    }
  }

  const summary = arms.map((arm) => {
    const done = rows.filter((r) => r.arm === arm && r.status === 200);
    const numbers = (key: 'reasoningTokens' | 'completionTokens' | 'ms') => done.map((r) => r[key]).filter((v): v is number => typeof v === 'number');
    return {
      arm,
      calls: rows.filter((r) => r.arm === arm).length,
      answered: done.length,
      empty: done.filter((r) => r.issues === 0).length,
      notParsed: done.filter((r) => r.issues === null).length,
      emptyWithReasoning: done.filter((r) => r.issues === 0 && r.reasoningChars > 0).length,
      meanIssues: mean(done.map((r) => r.issues ?? 0)),
      meanReasoningTokens: mean(numbers('reasoningTokens')),
      meanReasoningTokensWhenEmpty: mean(done.filter((r) => r.issues === 0).map((r) => r.reasoningTokens ?? 0)),
      meanCompletionTokens: mean(numbers('completionTokens')),
      meanMs: mean(numbers('ms')),
    };
  });
  writeFileSync(`${outDir}summary.json`, JSON.stringify({ model: config.model, baselineEffort: config.reasoningEffort, answered, summary, rows }, null, 2) + '\n');
  console.table(summary);
  console.log(`Written to ${outDir}`);
  return 0;
}

process.exitCode = await main();
