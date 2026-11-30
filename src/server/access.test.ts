import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runOf } from '../store/run-store.js';
import { testServer } from './test-kit.js';

// Who sees what (docs/adr/0004-accounts-and-per-user-data.md): a user sees the shipped examples,
// their own cases and their own runs; anything of another user answers 404, and the one job of
// the server is shown only to its owner.

let server: ReturnType<typeof testServer>;
let a: string;
let b: string;
const asA = (path: string, init = {}) => server.call(path, init, a);
const asB = (path: string, init = {}) => server.call(path, init, b);
const json = async (res: Response | Promise<Response>) => (await res).json();
const input = () => JSON.parse(readFileSync(join(server.root, 'cases/clinic/input.json'), 'utf8'));

beforeEach(async () => {
  server = testServer(['clinic', 'mama-crm']);
  a = await server.signUp('a@example.org');
  b = await server.signUp('b@example.org');
});
afterEach(() => rmSync(server.root, { recursive: true, force: true }));

describe('per-user data', () => {
  it('shows a new case to its owner only; its name stays taken for everyone', async () => {
    expect((await asA('/api/cases', { body: { name: 'a-case', input: input() } })).status).toBe(201);
    const listA = (await json(asA('/api/cases'))).cases;
    expect(listA.map((c: { name: string; owned: boolean }) => `${c.name}:${c.owned}`).sort()).toEqual(['a-case:true', 'clinic:false', 'mama-crm:false']);
    const listB = (await json(asB('/api/cases'))).cases;
    expect(listB.map((c: { name: string }) => c.name).sort()).toEqual(['clinic', 'mama-crm']);

    for (const path of ['/api/cases/a-case/input', '/api/cases/a-case/runs', '/api/cases/a-case/history']) expect((await asB(path)).status, path).toBe(404);
    expect((await asB('/api/cases/a-case/runs', { body: {} })).status).toBe(404);
    expect(server.jobs.started).toEqual([]);
    expect((await asB('/api/cases', { body: { name: 'a-case', input: input() } })).status).toBe(409);
    expect((await asA('/api/cases/a-case/input')).status).toBe(200);
  });

  it('shows a run of an example case to the user who started it only', async () => {
    const { run } = await json(asA('/api/cases/clinic/runs', { body: {} }));
    server.jobs.stop();
    const stored = runOf(server.store, 'clinic', run);
    await stored.writeSummary({ phase: 'build', status: 'done', rows: [] });
    await stored.writeJson('1-clarify/output.json', { issues: [] });
    await stored.writeJson('model.json', { revision: 0, components: [], relationships: [] });
    await stored.writeText('diagram.svg', '<svg/>');
    await stored.writeText('diagram.puml', '@startuml\n@enduml');

    const count = async (as: typeof asA) => (await json(as('/api/cases'))).cases.find((c: { name: string }) => c.name === 'clinic').runs;
    expect([await count(asA), await count(asB)]).toEqual([1, 0]);
    expect((await json(asA('/api/cases/clinic/runs'))).runs).toHaveLength(1);
    expect((await json(asB('/api/cases/clinic/runs'))).runs).toEqual([]);
    expect((await json(asB('/api/cases/clinic/history'))).runs).toEqual([]);

    const base = `/api/cases/clinic/runs/${run}`;
    for (const path of [base, `${base}/files/model.json`, `${base}/diagram.svg`, `${base}/diagram.puml`]) {
      expect((await asA(path)).status, path).toBe(200);
      expect((await asB(path)).status, path).toBe(404);
    }
    expect((await asB(`${base}/answers`, { body: { answers: [] } })).status).toBe(404);
    expect((await asB(`${base}/reviews`, { body: { revision: 0, decision: 'accept', comment: '' } })).status).toBe(404);
    expect(await stored.has('answers.json')).toBe(false);
    expect(await stored.has('9-review/reviews.json')).toBe(false);
  });

  it('shows runs without an owner to nobody until they are claimed', async () => {
    const cli = runOf(server.store, 'clinic', 'cli-run');
    await cli.writeSummary({ phase: 'all', status: 'done', rows: [] });
    expect((await asA('/api/cases/clinic/runs/cli-run')).status).toBe(404);
    expect((await json(asA('/api/cases/clinic/runs'))).runs).toEqual([]);
    const { user } = await json(asA('/api/auth/me'));
    expect(await server.store.claimUnownedRuns(user.id)).toBe(1);
    expect((await asA('/api/cases/clinic/runs/cli-run')).status).toBe(200);
    expect((await asB('/api/cases/clinic/runs/cli-run')).status).toBe(404);
  });

  it('shows the job to its owner only; others see busy and nothing that names it', async () => {
    const started = await json(asA('/api/cases/clinic/runs', { body: {} }));
    const forA = await json(asA('/api/cases'));
    expect(forA).toMatchObject({ busy: true, external: null, job: { caseName: 'clinic', runId: started.run } });
    expect((await json(asA(`/api/cases/clinic/runs/${started.run}`))).job).toMatchObject({ runId: started.run });

    const forB = await json(asB('/api/cases'));
    expect(forB).toMatchObject({ busy: true, external: null, job: null });
    const refused = await asB('/api/cases/mama-crm/runs', { body: {} });
    expect(refused.status).toBe(409);
    const text = JSON.stringify(await refused.json());
    expect(text).not.toContain('clinic');
    expect(text).not.toContain(started.run);
    expect(await json(asB('/api/job/stop', { body: {} }))).toEqual({ stopped: false });
    expect(server.jobs.active()).not.toBeNull();

    expect(await json(asA('/api/job/stop', { body: {} }))).toEqual({ stopped: true });
    expect(await json(asB('/api/cases'))).toMatchObject({ busy: false, job: null });
  });
});
