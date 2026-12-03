import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Finding } from '../contracts/finding.js';
import { writeArtefact } from '../core/artefacts.js';
import { validateInput } from '../steps/0-input/step.js';

// A new case from the UI: structured Solution Architect requirements checked by step 0, then written once as
// cases/<name>/input.json, exactly as given. An existing case is never overwritten: its
// input.json is not edited after it exists (CLAUDE.md).

/** Lower-case directory name, so a case reads the same in the URL, on disk and in `run-case <case>`. */
export const CASE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface CheckInputResult {
  ok: boolean;
  findings: Finding[];
}

/** Step 0 on a candidate input, without writing anything. */
export function checkInput(raw: unknown): CheckInputResult {
  const { ok, findings } = validateInput(raw);
  return { ok, findings };
}

export type AddCaseResult =
  | { ok: true; name: string; findings: Finding[] }
  | { ok: false; reason: 'bad_name' | 'exists' | 'invalid'; message: string; findings: Finding[] };

/** Every check of addCase, without writing: the server records the case's owner in between. */
export function prepareCase(root: string, name: string, raw: unknown): AddCaseResult {
  if (!CASE_NAME.test(name)) {
    return { ok: false, reason: 'bad_name', message: 'Case name must be 1-40 characters of a-z, 0-9 and "-", starting with a letter or digit.', findings: [] };
  }
  if (existsSync(join(root, 'cases', name))) return { ok: false, reason: 'exists', message: `Case ${name} already exists; its input.json is not overwritten.`, findings: [] };
  const { ok, findings } = checkInput(raw);
  if (!ok) return { ok: false, reason: 'invalid', message: 'The input has blocking findings from step 0.', findings };
  return { ok: true, name, findings };
}

/** Writes cases/<name>/input.json of a case prepareCase accepted. */
export const writeCase = (root: string, name: string, raw: unknown): void => writeArtefact(join(root, 'cases', name), 'input.json', raw);

export function addCase(root: string, name: string, raw: unknown): AddCaseResult {
  const result = prepareCase(root, name, raw);
  if (result.ok) writeCase(root, name, raw);
  return result;
}
