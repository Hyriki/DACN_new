import type { Artefact, RunStore, Summary } from './run-store.js';

/** A store that lives in the process: the same behaviour as PostgreSQL, for tests. */
export class MemoryRunStore implements RunStore {
  // Values are kept serialised, so a caller never shares an object with the store.
  private readonly runs = new Map<string, { caseName: string; runId: string; summary: string | null; artefacts: Map<string, { kind: 'json' | 'text'; body: string }> }>();
  private readonly key = (caseName: string, runId: string) => `${caseName}\u0000${runId}`;

  private run(caseName: string, runId: string) {
    const key = this.key(caseName, runId);
    let run = this.runs.get(key);
    if (!run) {
      run = { caseName, runId, summary: null, artefacts: new Map() };
      this.runs.set(key, run);
    }
    return run;
  }
  private artefact(path: string, a: { kind: 'json' | 'text'; body: string }): Artefact {
    return a.kind === 'json' ? { path, kind: 'json', value: JSON.parse(a.body) } : { path, kind: 'text', value: a.body };
  }

  async ensureRun(caseName: string, runId: string) {
    this.run(caseName, runId);
  }
  async hasRun(caseName: string, runId: string) {
    return this.runs.has(this.key(caseName, runId));
  }
  async listRuns(caseName: string) {
    return [...this.runs.values()].filter((r) => r.caseName === caseName).map((r) => r.runId).sort().reverse();
  }
  async listRunning() {
    return [...this.runs.values()]
      .map((r) => ({ caseName: r.caseName, runId: r.runId, summary: r.summary === null ? null : (JSON.parse(r.summary) as Summary) }))
      .filter((r): r is { caseName: string; runId: string; summary: Summary } => r.summary?.status === 'running');
  }
  async readSummary(caseName: string, runId: string) {
    const summary = this.runs.get(this.key(caseName, runId))?.summary ?? null;
    return summary === null ? null : (JSON.parse(summary) as Summary);
  }
  async writeSummary(caseName: string, runId: string, summary: Summary) {
    this.run(caseName, runId).summary = JSON.stringify(summary);
  }
  async write(caseName: string, runId: string, artefacts: Artefact[]) {
    const run = this.run(caseName, runId);
    for (const a of artefacts) run.artefacts.set(a.path, a.kind === 'json' ? { kind: 'json', body: JSON.stringify(a.value ?? null) } : { kind: 'text', body: a.value });
  }
  async read(caseName: string, runId: string, path: string) {
    const a = this.runs.get(this.key(caseName, runId))?.artefacts.get(path);
    return a ? this.artefact(path, a) : null;
  }
  async has(caseName: string, runId: string, path: string) {
    return this.runs.get(this.key(caseName, runId))?.artefacts.has(path) ?? false;
  }
  async readEnding(caseName: string, runId: string, suffix: string) {
    const artefacts = this.runs.get(this.key(caseName, runId))?.artefacts ?? new Map<string, { kind: 'json' | 'text'; body: string }>();
    return [...artefacts].filter(([path]) => path.endsWith(suffix)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([path, a]) => this.artefact(path, a));
  }
  async appendText(caseName: string, runId: string, path: string, text: string) {
    const run = this.run(caseName, runId);
    const before = run.artefacts.get(path);
    run.artefacts.set(path, { kind: 'text', body: (before?.kind === 'text' ? before.body : '') + text });
  }
  async close() {}
}
