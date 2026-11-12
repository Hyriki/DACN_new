import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes `value` as pretty JSON to `<dir>/<name>`, creating the directory when needed. */
export function writeArtefact(dir: string, name: string, value: unknown): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value, null, 2) + '\n');
}

/** Moves the files of `dir` whose name passes `match` into `<dir>/<subdir>`. Missing directory: nothing to move. */
export function moveArtefacts(dir: string, subdir: string, match: (name: string) => boolean): void {
  if (!existsSync(dir)) return;
  const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && match(entry.name));
  if (names.length === 0) return;
  mkdirSync(join(dir, subdir), { recursive: true });
  for (const { name } of names) renameSync(join(dir, name), join(dir, subdir, name));
}
