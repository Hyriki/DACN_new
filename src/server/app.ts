import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono, type Context } from 'hono';
import { addCase, checkInput } from '../pipeline/add-case.js';
import { reviewRun } from '../pipeline/review-run.js';
import type { RunStore } from '../store/run-store.js';
import { BusyError, type ActiveJob, type JobRunner, type JobSpec } from './jobs.js';
import { createRunView } from './run-view.js';

// The HTTP API of the UI (README "UI"): the routes and what each may do. Cases are files
// (cases/<case>/input.json); runs are in the run store and are shown through run-view.ts.
// The pipeline itself runs in a child process (jobs.ts). This file writes three things only:
// a new case (pipeline/add-case.ts), the BA's answers of a run, and step 9 decisions
// (pipeline/review-run.ts).

const NAME = /^[\w-]+$/;
/** One path segment of an artefact: a plain name, never '..'. */
const SEGMENT = /^[\w-]+(\.[\w-]+)*$/;
const REQUIREMENT_LISTS = ['functional_requirements', 'non_functional_requirements', 'constraints'];
const readJson = (path: string): any => JSON.parse(readFileSync(path, 'utf8'));
/** A case or run name that is not a plain name; answered with 400 before anything is read. */
class BadName extends Error {}

export function createApp(root: string, jobs: JobRunner, store: RunStore): Hono {
  const app = new Hono();
  const view = createRunView(store, jobs);
  const checked = (name: string) => {
    if (!NAME.test(name)) throw new BadName(`bad name: ${name}`);
    return name;
  };
  const caseDir = (name: string) => join(root, 'cases', checked(name));
  /** The run a request names. */
  const runOf = (c: Context) => view.of(checked(c.req.param('case')!), checked(c.req.param('run')!));

  const startJob = async (c: Context, spec: JobSpec, ok: (job: ActiveJob) => Response) => {
    const busy = jobs.active();
    if (busy) return c.json({ error: new BusyError(busy).message, job: busy }, 409);
    const other = await view.external();
    if (other) return c.json({ error: `run-case ${other} is running outside the UI; wait for it to finish.` }, 409);
    // The run exists from here on, so it is visible before run-case has stored anything.
    await store.ensureRun(spec.caseName, spec.runId);
    try {
      return ok(jobs.start(spec));
    } catch (error) {
      if (error instanceof BusyError) return c.json({ error: error.message, job: error.job }, 409);
      throw error;
    }
  };

  // ------------------------------------------------------------------ cases

  app.use('/api/cases/:case/*', async (c, next) => {
    const caseName = c.req.param('case');
    if (!existsSync(join(caseDir(caseName), 'input.json'))) return c.json({ error: `case ${caseName} not found` }, 404);
    await next();
  });

  app.get('/api/cases', async (c) => {
    const dir = join(root, 'cases');
    const names = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && NAME.test(e.name) && existsSync(join(dir, e.name, 'input.json')))
      .map((e) => e.name);
    const cases = await Promise.all(names.map(async (name) => {
      const input = readJson(join(dir, name, 'input.json'));
      return {
        name,
        title: typeof input?.title === 'string' ? input.title : name,
        requirements: REQUIREMENT_LISTS.reduce((n, k) => n + (Array.isArray(input?.[k]) ? input[k].length : 0), 0),
        runs: (await store.listRuns(name)).length,
      };
    }));
    return c.json({ cases, job: jobs.active(), external: jobs.active() ? null : await view.external() });
  });

  // Step 0 on a candidate input (a dropped file, pasted JSON, or a case's input), nothing written.
  app.post('/api/check-input', async (c) => {
    const body = await c.req.json().catch(() => null);
    return c.json(checkInput(body?.input));
  });

  // A new case: cases/<name>/input.json, written once after step 0 passes.
  app.post('/api/cases', async (c) => {
    const body = await c.req.json().catch(() => null);
    const result = addCase(root, typeof body?.name === 'string' ? body.name : '', body?.input);
    if (result.ok) return c.json({ name: result.name, findings: result.findings }, 201);
    const status = result.reason === 'exists' ? 409 : result.reason === 'bad_name' ? 400 : 422;
    return c.json({ error: result.message, findings: result.findings }, status);
  });

  app.get('/api/cases/:case/input', (c) => c.json(readJson(join(caseDir(c.req.param('case')), 'input.json'))));

  // ------------------------------------------------------------------ runs: reading

  app.get('/api/cases/:case/runs', async (c) => {
    const caseName = c.req.param('case');
    const ids = (await store.listRuns(caseName)).filter((id) => NAME.test(id));
    return c.json({ runs: await Promise.all(ids.map((id) => view.brief(view.of(caseName, id)))) });
  });

  // The history screen: every run of the case with its cost and what it produced.
  app.get('/api/cases/:case/history', async (c) => {
    const caseName = c.req.param('case');
    const ids = (await store.listRuns(caseName)).filter((id) => NAME.test(id));
    return c.json({ runs: await Promise.all(ids.map((id) => view.history(view.of(caseName, id)))) });
  });

  app.get('/api/cases/:case/runs/:run', async (c) => {
    const run = runOf(c);
    if (!(await view.exists(run))) return c.json({ error: 'run not found' }, 404);
    return c.json(await view.detail(run));
  });

  // One JSON artefact of the run, by the path it was stored under, e.g. files/5-interactions/rev-1/output.json.
  app.get('/api/cases/:case/runs/:run/files/:path{.+\\.json}', async (c) => {
    const segments = c.req.param('path').split('/');
    if (segments.some((s) => !SEGMENT.test(s))) return c.json({ error: 'bad path' }, 400);
    const artefact = await store.read(checked(c.req.param('case')), checked(c.req.param('run')), segments.join('/'));
    if (artefact?.kind !== 'json') return c.json({ error: 'not found' }, 404);
    return c.body(JSON.stringify(artefact.value, null, 2) + '\n', 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  app.get('/api/cases/:case/runs/:run/diagram.svg', async (c) => {
    const svg = await runOf(c).text('diagram.svg');
    if (svg === null) return c.text('no diagram', 404);
    return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
  });

  app.get('/api/cases/:case/runs/:run/diagram.puml', async (c) => {
    const puml = await runOf(c).text('diagram.puml');
    return puml === null ? c.text('no diagram', 404) : c.text(puml);
  });

  // ------------------------------------------------------------------ runs: starting, answering, reviewing

  app.post('/api/job/stop', (c) => c.json({ stopped: jobs.stop() }));

  // Starts a run: steps 0-1, then the run waits for answers. Cached LLM responses are replayed
  // unless the body says `useCache: false`, so the same case with the same answers gives the same model.
  app.post('/api/cases/:case/runs', async (c) => {
    const caseName = c.req.param('case');
    const body = await c.req.json().catch(() => ({}));
    const runId = new Date().toISOString().replace(/[:.]/g, '-');
    return startJob(c, { caseName, runId, phase: 'clarify', useCache: body?.useCache !== false }, (job) => c.json({ run: runId, job }, 201));
  });

  // The BA's answers to step 1, then steps 2-8 with them. Blank answers are left out:
  // that question stays unanswered, as if the BA skipped it.
  app.post('/api/cases/:case/runs/:run/answers', async (c) => {
    const run = runOf(c);
    if (!(await view.exists(run))) return c.json({ error: 'run not found' }, 404);
    const state = await view.state(run);
    const summary = await run.summary();
    const canBuild = state === 'awaiting_answers' || (summary?.phase === 'build' && (state === 'failed' || state === 'interrupted'));
    if (!canBuild) return c.json({ error: `run is ${state}; answers are taken after step 1 only` }, 409);

    const body = await c.req.json().catch(() => null);
    const given: any[] = Array.isArray(body?.answers) ? body.answers : [];
    const issues: any[] = (await run.json('1-clarify/output.json'))?.issues ?? [];
    const asked = new Map(issues.filter((i) => typeof i?.question === 'string').map((i) => [i.id, i]));
    const answers = given.flatMap((g) => {
      const issue = asked.get(g?.issueId);
      const answer = typeof g?.answer === 'string' ? g.answer.trim() : '';
      return issue && answer !== '' ? [{ question: issue.question, requirementIds: issue.requirementIds ?? [], answer }] : [];
    });
    // run-case reads the run's answers.json in the build phase, which replays or calls fresh as the clarify phase did.
    await run.writeJson('answers.json', { note: `Answered in the UI at ${new Date().toISOString()}.`, answers });
    const spec: JobSpec = { caseName: run.caseName, runId: run.runId, phase: 'build', useCache: summary?.useCache !== false };
    return startJob(c, spec, (job) => c.json({ answers: answers.length, job }, 202));
  });

  app.post('/api/cases/:case/runs/:run/reviews', async (c) => {
    const run = runOf(c);
    if (!(await view.exists(run))) return c.json({ error: 'run not found' }, 404);
    if ((await view.state(run)) === 'running') return c.json({ error: 'run is still running' }, 409);
    const result = await reviewRun(run, await c.req.json().catch(() => null));
    return c.json(result, result.ok ? 201 : 422);
  });

  app.onError((error, c) => c.json({ error: error.message }, error instanceof BadName ? 400 : 500));
  return app;
}
