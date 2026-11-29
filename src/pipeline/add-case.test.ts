import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addCase, checkInput } from './add-case.js';

const CLINIC: unknown = JSON.parse(readFileSync(new URL('../../cases/clinic/input.json', import.meta.url), 'utf8'));

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'dacn-case-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('add-case', () => {
  it('checks an input with step 0 without writing it', () => {
    expect(checkInput(CLINIC)).toEqual({ ok: true, findings: [] });
    const bad = checkInput({ title: 'x' });
    expect(bad.ok).toBe(false);
    expect(bad.findings.some((f) => f.severity === 'blocking')).toBe(true);
    expect(existsSync(join(root, 'cases'))).toBe(false);
  });

  it('writes a valid input once, as given', () => {
    expect(addCase(root, 'clinic-2', CLINIC)).toEqual({ ok: true, name: 'clinic-2', findings: [] });
    expect(JSON.parse(readFileSync(join(root, 'cases/clinic-2/input.json'), 'utf8'))).toEqual(CLINIC);
  });

  it('never overwrites an existing case', () => {
    addCase(root, 'clinic-2', CLINIC);
    const again = addCase(root, 'clinic-2', { ...(CLINIC as object), title: 'changed' });
    expect(again).toMatchObject({ ok: false, reason: 'exists' });
    expect(JSON.parse(readFileSync(join(root, 'cases/clinic-2/input.json'), 'utf8'))).toEqual(CLINIC);
  });

  it('refuses a name that is not a plain lower-case directory name', () => {
    for (const name of ['', '../x', 'A', 'a b', 'a/b', '-a']) {
      expect(addCase(root, name, CLINIC)).toMatchObject({ ok: false, reason: 'bad_name' });
    }
    expect(existsSync(join(root, 'cases'))).toBe(false);
  });

  it('refuses an input with blocking findings and writes nothing', () => {
    const result = addCase(root, 'broken', { title: 'x' });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    expect(result.findings.length).toBeGreaterThan(0);
    expect(existsSync(join(root, 'cases/broken'))).toBe(false);
  });
});
