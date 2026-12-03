import type { Finding } from '../../contracts/finding.js';
import { SystemInput } from '../../contracts/input.js';
import { checkCrossField, issuesToFindings } from './rules.js';

export interface ValidateInputResult {
  ok: boolean;
  /** Present only when ok; a parsed copy, never the object passed in. */
  input?: SystemInput;
  findings: Finding[];
}

/**
 * Step 0: programmatic validation of structured Solution Architect requirements (report 4.2, PFR-01).
 * Pure: does not call an LLM, does not repair or mutate `raw`, reports every error.
 */
export function validateInput(raw: unknown): ValidateInputResult {
  const parsed = SystemInput.safeParse(raw);
  const findings = [
    ...(parsed.success ? [] : issuesToFindings(parsed.error.issues, raw)),
    ...checkCrossField(raw),
  ];
  const ok = parsed.success && !findings.some((f) => f.severity === 'blocking');
  return ok ? { ok, input: parsed.data, findings } : { ok: false, findings };
}
