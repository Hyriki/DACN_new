import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Artefact files of a step. A step writes into the directory it is given (request.json, raw.json,
// output.json, findings.json, ...). For a run that directory is scratch space the pipeline stores
// in the database afterwards (store/scratch.ts); a step never talks to the database itself.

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
