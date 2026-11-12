import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes `value` as pretty JSON to `<dir>/<name>`, creating the directory when needed. */
export function writeArtefact(dir: string, name: string, value: unknown): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value, null, 2) + '\n');
}
