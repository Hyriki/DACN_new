import type { Finding, Severity } from '../contracts/finding.js';

// Findings of the LLM wrapper. They describe the transport and the JSON
// envelope only; whether the content fits a step's contract is that step's job.

export const RULES = {
  /** More HTTP calls than LLM_MAX_CALLS in this process. No network call is made. */
  BUDGET: 'LLM-BUDGET',
  /** HTTP 4xx/5xx, a network failure, or a 2xx body that is not a chat completion, after retries. */
  HTTP_ERROR: 'LLM-HTTP-ERROR',
  /** No complete response within LLM_TIMEOUT_MS, after retries. */
  TIMEOUT: 'LLM-TIMEOUT',
  /** Content is not parseable JSON, after retries. Never repaired. */
  NOT_JSON: 'LLM-NOT-JSON',
  /** Content parses, but the root is not an object. */
  NOT_OBJECT: 'LLM-NOT-OBJECT',
  /** finish_reason says the output was cut at the token limit. Not retried. */
  TRUNCATED: 'LLM-TRUNCATED',
  /** A key appears twice in one object; JSON.parse kept the last value. */
  DUPLICATE_KEY: 'LLM-DUPLICATE-KEY',
  /** Content was wrapped in a Markdown code fence, which was stripped. */
  FENCED_JSON: 'LLM-FENCED-JSON',
} as const;

const SEVERITY: Record<(typeof RULES)[keyof typeof RULES], Severity> = {
  [RULES.BUDGET]: 'blocking',
  [RULES.HTTP_ERROR]: 'blocking',
  [RULES.TIMEOUT]: 'blocking',
  [RULES.NOT_JSON]: 'blocking',
  [RULES.NOT_OBJECT]: 'blocking',
  [RULES.TRUNCATED]: 'blocking',
  [RULES.DUPLICATE_KEY]: 'warning',
  [RULES.FENCED_JSON]: 'info',
};

/** `path` is a JSON pointer into the parsed content; '' when the finding is about the whole call. */
export function llmFinding(ruleId: (typeof RULES)[keyof typeof RULES], message: string, path = ''): Finding {
  return { ruleId, severity: SEVERITY[ruleId], path, message };
}
