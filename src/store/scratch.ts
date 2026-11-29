import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Artefact, RunHandle } from './run-store.js';

// The bridge between steps, which write artefact files into a directory, and the run store.
// A run gets a scratch directory under the system's temp folder; after every step the pipeline
// flushes it: the files are read back, stored as artefacts of the run under the same relative
// paths, and removed. Nothing of a run stays on disk.

/**
 * Every file under `dir` as an artefact, its path relative to `dir` with '/' separators and
 * `prefix` in front. A .json file that parses is a JSON artefact; anything else is kept as text
 * (.jsonl, .svg, .puml, a .json file cut short by a crash). Missing directory: no artefacts.
 */
export function collectArtefacts(dir: string, prefix = ''): Artefact[] {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const out: Artefact[] = [];
  for (const entry of entries) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) out.push(...collectArtefacts(join(dir, entry.name), `${path}/`));
    else if (entry.isFile()) out.push(toArtefact(path, readFileSync(join(dir, entry.name), 'utf8')));
  }
  return out;
}

function toArtefact(path: string, body: string): Artefact {
  if (path.endsWith('.json')) {
    try {
      return { path, kind: 'json', value: JSON.parse(body) };
    } catch {
      // Not one JSON document (cut short): kept as it is.
    }
  }
  return { path, kind: 'text', value: body };
}

export class Scratch {
  readonly root = mkdtempSync(join(tmpdir(), 'dacn-run-'));

  constructor(private readonly run: RunHandle) {}

  /** The directory a step writes into, e.g. dir('2-workflows'). */
  dir(step: string): string {
    return join(this.root, step);
  }

  /** Stores what the steps have written so far, then empties the directory. */
  async flush(): Promise<void> {
    const artefacts = collectArtefacts(this.root);
    if (artefacts.length === 0) return;
    await this.run.write(artefacts);
    rmSync(this.root, { recursive: true, force: true });
    mkdirSync(this.root, { recursive: true });
  }

  dispose(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
