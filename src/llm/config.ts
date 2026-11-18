import { existsSync } from 'node:fs';

// The provider also accepts "medium" (measured 13/11/2026 by eval/clarify-empty.ts, arm E2, on
// step 1 of clinic: 0/10 empty answers against 1/10 for low, but about 14x the reasoning tokens
// and 3x the time). It is deliberately not listed: no step uses it.
export const REASONING_EFFORTS = ['low', 'high', 'max'] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export interface LlmConfig {
  /** Without a trailing slash; the client appends /chat/completions. */
  baseUrl: string;
  /** Only ever placed in the Authorization header. */
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
  /** null: not sent, the provider default applies (Kimi K3: max). */
  reasoningEffort: ReasoningEffort | null;
  /** Sent as max_completion_tokens. */
  maxOutputTokens: number;
  /** HTTP calls allowed per process, retries included. */
  maxCalls: number;
}

type Env = Record<string, string | undefined>;

function integer(env: Env, name: string, fallback: number, min: number): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Environment variable ${name} must be an integer >= ${min}.`);
  }
  return value;
}

/** Pure. Error messages name variables and never include their values. */
export function loadConfig(env: Env): LlmConfig {
  const required = ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'] as const;
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}. Copy .env.example to .env and fill them in.`);
  }
  const effort = env.LLM_REASONING_EFFORT?.trim() || null;
  if (effort !== null && !(REASONING_EFFORTS as readonly string[]).includes(effort)) {
    throw new Error(`Environment variable LLM_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(', ')}.`);
  }
  return {
    baseUrl: env.LLM_BASE_URL!.trim().replace(/\/+$/, ''),
    apiKey: env.LLM_API_KEY!.trim(),
    model: env.LLM_MODEL!.trim(),
    timeoutMs: integer(env, 'LLM_TIMEOUT_MS', 180_000, 1),
    maxRetries: integer(env, 'LLM_MAX_RETRIES', 2, 0),
    reasoningEffort: effort as ReasoningEffort | null,
    maxOutputTokens: integer(env, 'LLM_MAX_OUTPUT_TOKENS', 32_768, 1),
    // run-case with two restructure passes makes about 25 calls (measured 18/11/2026); 40 leaves room for retries.
    maxCalls: integer(env, 'LLM_MAX_CALLS', 40, 1),
  };
}

/** Loads `.env` from the working directory (variables already set win), then reads process.env. */
export function loadConfigFromProcess(): LlmConfig {
  if (existsSync('.env')) process.loadEnvFile('.env');
  return loadConfig(process.env);
}
