import type { RunDetail } from '../api/types';

export interface Failure { title: string; message: string; hint?: string }

const AUTH = /HTTP 401|Invalid Authentication|Missing required environment/;
const AUTH_HINT = 'The LLM settings in .env (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL) do not work: a variable is missing or the provider rejected the key. Fix .env, then start a new run.';

/**
 * Why a run stopped without finishing: the failed step's blocking finding or, for a crash, the
 * Error line of its log. Null for a run that is fine.
 */
export function failureOf(detail: RunDetail): Failure | null {
  if (detail.state !== 'failed' && detail.state !== 'interrupted') return null;
  // A crash (uncaught error) never writes status: failed, so the run reads as interrupted; its log says why.
  const logError = detail.log.split('\n').reverse().find((l) => /^\s*(Error|\w+Error):/.test(l))?.trim();
  if (detail.state === 'interrupted' && !logError) {
    return {
      title: 'Run stopped midway',
      message: 'The run-case process is no longer running (it was stopped, or the server restarted).',
      hint: 'Start a new run to try again.',
    };
  }
  const failed = detail.summary?.rows.find((r) => !r.ok);
  const blocking = detail.findings.flatMap((g) => g.findings).find((f) => f.severity === 'blocking');
  const message = blocking ? `${blocking.ruleId}: ${blocking.message}` : logError ?? 'Unknown error; see the run log (console.log).';
  return {
    title: failed ? `Run stopped at step ${failed.step}` : 'Run stopped before writing its results',
    message,
    ...(AUTH.test(message) ? { hint: AUTH_HINT } : {}),
  };
}
