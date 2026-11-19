import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Hono, type Context } from 'hono';
import { readReviews, reviewedPackage, reviewRun } from '../pipeline/review-run.js';
import { BusyError, type ActiveJob, type JobRunner, type JobSpec } from './jobs.js';

// Thin HTTP API over the run directories (README "UI"). The pipeline itself runs in a child
// process (jobs.ts); this file only reads artefacts, writes the answers file of a run, and
// records step 9 decisions through pipeline/review-run.ts.

/**
 * What the UI shows for a run, derived from summary.json and the active job:
 * running → awaiting_answers (clarify phase done) → running → done | failed.
 * interrupted: summary says running but no process is (stopped, or the server restarted).
 */
export type RunState = 'running' | 'awaiting_answers' | 'done' | 'failed' | 'interrupted';

const NAME = /^[\w-]+$/;
const readJson = (path: string): any => JSON.parse(readFileSync(path, 'utf8'));
/** A case or run name that is not a plain directory name; answered with 400 before touching the disk. */
class BadName extends Error {}
const readJsonOr = (path: string, fallback: unknown): any => (existsSync(path) ? readJson(path) : fallback);

/** True when a process with this pid exists (EPERM: it exists but belongs to someone else). */
const alive = (pid: unknown): boolean => {
  if (typeof pid !== 'number') return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

export function createApp(root: string, jobs: JobRunner): Hono {
  const app = new Hono();
  const checked = (name: string) => {
    if (!NAME.test(name)) throw new BadName(`bad name: ${name}`);
    return name;
  };
  const caseDir = (name: string) => join(root, 'cases', checked(name));
  const runDir = (caseName: string, runId: string) => join(root, 'runs', checked(caseName), checked(runId));

  const stateOf = (caseName: string, runId: string): RunState => {
    const job = jobs.active();
    if (job && job.caseName === caseName && job.runId === runId) return 'running';
    const dir = runDir(caseName, runId);
    const summary = readJsonOr(join(dir, 'summary.json'), null);
    // Runs made by the CLI before summary.json had a status: judged by what they left.
    if (!summary?.status) return existsSync(join(dir, 'diagram.svg')) ? 'done' : 'failed';
    // A run-case started outside the UI (CLI) is still running while its process lives.
    if (summary.status === 'running') return alive(summary.pid) ? 'running' : 'interrupted';
    if (summary.status === 'failed') return 'failed';
    return summary.phase === 'clarify' ? 'awaiting_answers' : 'done';
  };

  const runBrief = (caseName: string, runId: string) => {
    const dir = runDir(caseName, runId);
    const summary = readJsonOr(join(dir, 'summary.json'), null);
    const pkg = reviewedPackage(dir);
    const latest = pkg ? readReviews(dir).filter((r) => r.revision === pkg.revision).at(-1) ?? null : null;
    return {
      run: runId,
      state: stateOf(caseName, runId),
      phase: summary?.phase ?? 'all',
      startedAt: summary?.startedAt ?? null,
      revision: pkg?.revision ?? null,
      stopped: pkg?.stopped ?? null,
      decision: latest?.decision ?? null,
    };
  };

  const listRuns = (caseName: string) => {
    const dir = join(root, 'runs', caseName);
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && NAME.test(e.name) && runExists(caseName, e.name))
      .map((e) => e.name)
      .sort()
      .reverse();
  };

  /** Every findings.json under the run, labelled by its directory (e.g. 5-interactions/rev-1). */
  const collectFindings = (dir: string) => {
    const out: { step: string; findings: unknown[] }[] = [];
    if (!existsSync(dir)) return out;
    const walk = (current: string, depth: number) => {
      for (const e of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) {
        if (!e.isDirectory()) continue;
        const sub = join(current, e.name);
        if (depth === 0 && e.name === '9-review') continue;
        const file = join(sub, 'findings.json');
        if (existsSync(file)) {
          const findings = readJson(file);
          if (Array.isArray(findings) && findings.length > 0) out.push({ step: relative(dir, sub), findings });
        }
        if (depth < 2) walk(sub, depth + 1);
      }
    };
    walk(dir, 0);
    return out;
  };

  const tail = (file: string, bytes: number) => {
    if (!existsSync(file)) return '';
    const text = readFileSync(file, 'utf8');
    return text.length > bytes ? text.slice(-bytes) : text;
  };

  app.use('/api/cases/:case/*', async (c, next) => {
    const caseName = c.req.param('case');
    if (!existsSync(join(caseDir(caseName), 'input.json'))) return c.json({ error: `case ${caseName} not found` }, 404);
    await next();
  });

  app.get('/api/cases', (c) => {
    const dir = join(root, 'cases');
    const cases = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && NAME.test(e.name) && existsSync(join(dir, e.name, 'input.json')))
      .map((e) => {
        const input = readJson(join(dir, e.name, 'input.json'));
        return {
          name: e.name,
          title: typeof input?.title === 'string' ? input.title : e.name,
          requirements: ['functional_requirements', 'non_functional_requirements', 'constraints'].reduce((n, k) => n + (Array.isArray(input?.[k]) ? input[k].length : 0), 0),
          runs: listRuns(e.name).length,
        };
      });
    return c.json({ cases, job: jobs.active(), external: jobs.active() ? null : externalRun() });
  });

  app.get('/api/job', (c) => c.json({ job: jobs.active() }));
  app.post('/api/job/stop', (c) => c.json({ stopped: jobs.stop() }));

  app.get('/api/cases/:case/input', (c) => c.json(readJson(join(caseDir(c.req.param('case')), 'input.json'))));

  app.get('/api/cases/:case/runs', (c) => {
    const caseName = c.req.param('case');
    return c.json({ runs: listRuns(caseName).map((id) => runBrief(caseName, id)) });
  });

  // Starts a run: steps 0-1, then the run waits for answers.
  app.post('/api/cases/:case/runs', async (c) => {
    const caseName = c.req.param('case');
    const body = await c.req.json().catch(() => ({}));
    const runId = new Date().toISOString().replace(/[:.]/g, '-');
    return startJob(c, { caseName, runId, phase: 'clarify', useCache: body?.useCache === true }, (job) => c.json({ run: runId, job }, 201));
  });

  /**
   * A run-case started from the CLI that is still going, e.g. "clinic/2026-...". The provider
   * account allows one request at a time, so the UI does not start a job beside it.
   */
  const externalRun = (): string | null => {
    const runsRoot = join(root, 'runs');
    if (!existsSync(runsRoot)) return null;
    for (const c of readdirSync(runsRoot, { withFileTypes: true })) {
      if (!c.isDirectory() || !NAME.test(c.name)) continue;
      for (const r of readdirSync(join(runsRoot, c.name), { withFileTypes: true })) {
        if (!r.isDirectory()) continue;
        const summary = readJsonOr(join(runsRoot, c.name, r.name, 'summary.json'), null);
        if (summary?.status === 'running' && alive(summary.pid)) return `${c.name}/${r.name}`;
      }
    }
    return null;
  };
  const startJob = (c: Context, spec: JobSpec, ok: (job: ActiveJob) => Response) => {
    const other = jobs.active() ? null : externalRun();
    if (other) return c.json({ error: `run-case ${other} is running outside the UI; wait for it to finish.` }, 409);
    try {
      return ok(jobs.start(spec));
    } catch (error) {
      if (error instanceof BusyError) return c.json({ error: error.message, job: error.job }, 409);
      throw error;
    }
  };

  /** A run directory run-case wrote to, or the active job's (which has nothing in it for a moment after the start). */
  const runExists = (caseName: string, runId: string) => {
    const job = jobs.active();
    if (job && job.caseName === caseName && job.runId === runId) return true;
    const dir = runDir(caseName, runId);
    return existsSync(join(dir, '0-input')) || existsSync(join(dir, 'summary.json'));
  };

  app.get('/api/cases/:case/runs/:run', (c) => {
    const caseName = c.req.param('case');
    const runId = c.req.param('run');
    if (!runExists(caseName, runId)) return c.json({ error: 'run not found' }, 404);
    const dir = runDir(caseName, runId);
    return c.json({
      ...runBrief(caseName, runId),
      summary: readJsonOr(join(dir, 'summary.json'), null),
      issues: readJsonOr(join(dir, '1-clarify', 'output.json'), { issues: [] }).issues ?? [],
      answers: readJsonOr(join(dir, 'answers.json'), null)?.answers ?? null,
      model: readJsonOr(join(dir, 'model.json'), null),
      hasSvg: existsSync(join(dir, 'diagram.svg')),
      findings: collectFindings(dir),
      package: reviewedPackage(dir),
      reviews: readReviews(dir),
      log: tail(join(dir, 'console.log'), 6000),
      job: jobs.active(),
    });
  });

  // One JSON artefact of the run, e.g. files/5-interactions/rev-1/output.json. Each segment is a plain
  // name (no '..'), and only .json files are served, so nothing outside the run directory is reachable.
  app.get('/api/cases/:case/runs/:run/files/:path{.+\\.json}', (c) => {
    const caseName = c.req.param('case');
    const runId = c.req.param('run');
    const segments = c.req.param('path').split('/');
    if (segments.some((s) => !/^[\w-]+(\.[\w-]+)*$/.test(s))) return c.json({ error: 'bad path' }, 400);
    const file = join(runDir(caseName, runId), ...segments);
    if (!existsSync(file)) return c.json({ error: 'not found' }, 404);
    return c.body(readFileSync(file, 'utf8'), 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  app.get('/api/cases/:case/runs/:run/diagram.svg', (c) => {
    const file = join(runDir(c.req.param('case'), c.req.param('run')), 'diagram.svg');
    if (!existsSync(file)) return c.text('no diagram', 404);
    return c.body(readFileSync(file, 'utf8'), 200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
  });

  app.get('/api/cases/:case/runs/:run/diagram.puml', (c) => {
    const file = join(runDir(c.req.param('case'), c.req.param('run')), 'diagram.puml');
    if (!existsSync(file)) return c.text('no diagram', 404);
    return c.text(readFileSync(file, 'utf8'));
  });

  // The BA's answers to step 1, then steps 2-8 with them. Blank answers are left out:
  // that question stays unanswered, as if the BA skipped it.
  app.post('/api/cases/:case/runs/:run/answers', async (c) => {
    const caseName = c.req.param('case');
    const runId = c.req.param('run');
    if (!runExists(caseName, runId)) return c.json({ error: 'run not found' }, 404);
    const state = stateOf(caseName, runId);
    const summary = readJsonOr(join(runDir(caseName, runId), 'summary.json'), null);
    const canBuild = state === 'awaiting_answers' || (summary?.phase === 'build' && (state === 'failed' || state === 'interrupted'));
    if (!canBuild) return c.json({ error: `run is ${state}; answers are taken after step 1 only` }, 409);

    const body = await c.req.json().catch(() => null);
    const given: unknown[] = Array.isArray(body?.answers) ? body.answers : [];
    const dir = runDir(caseName, runId);
    const issues: any[] = readJsonOr(join(dir, '1-clarify', 'output.json'), { issues: [] }).issues ?? [];
    const byId = new Map(issues.filter((i) => typeof i?.question === 'string').map((i) => [i.id, i]));
    const answers = [];
    for (const g of given as any[]) {
      const issue = byId.get(g?.issueId);
      const answer = typeof g?.answer === 'string' ? g.answer.trim() : '';
      if (!issue || answer === '') continue;
      answers.push({ question: issue.question, requirementIds: issue.requirementIds ?? [], answer });
    }
    const answersFile = join(dir, 'answers.json');
    writeFileSync(answersFile, JSON.stringify({ note: `Answered in the UI at ${new Date().toISOString()}.`, answers }, null, 2) + '\n');
    return startJob(c, { caseName, runId, phase: 'build', answersFile, useCache: summary?.useCache === true }, (job) => c.json({ answers: answers.length, job }, 202));
  });

  app.post('/api/cases/:case/runs/:run/reviews', async (c) => {
    const caseName = c.req.param('case');
    const runId = c.req.param('run');
    if (!runExists(caseName, runId)) return c.json({ error: 'run not found' }, 404);
    if (stateOf(caseName, runId) === 'running') return c.json({ error: 'run is still running' }, 409);
    const body = await c.req.json().catch(() => null);
    const result = reviewRun(runDir(caseName, runId), body);
    return c.json(result, result.ok ? 201 : 422);
  });

  app.onError((error, c) => c.json({ error: error.message }, error instanceof BadName ? 400 : 500));
  return app;
}
