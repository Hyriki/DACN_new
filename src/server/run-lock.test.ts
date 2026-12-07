import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runOf } from '../store/run-store.js';
import { RunLocks } from './run-lock.js';
import { testServer } from './test-kit.js';

// Requests that change one run take turns (run-lock.ts): a read-append-write of a run's log never
// loses a record to a request sent at the same moment.

describe('RunLocks', () => {
  it('runs the work of one key one after the other, and of different keys side by side', async () => {
    const locks = new RunLocks();
    const log: string[] = [];
    const step = (name: string, ms: number) => async () => {
      log.push(`${name} start`);
      await new Promise((resolve) => setTimeout(resolve, ms));
      log.push(`${name} end`);
      return name;
    };
    const results = await Promise.all([locks.run('a', step('a1', 20)), locks.run('a', step('a2', 1)), locks.run('b', step('b1', 5))]);
    expect(results).toEqual(['a1', 'a2', 'b1']);
    expect(log.indexOf('a2 start')).toBeGreaterThan(log.indexOf('a1 end'));
    expect(log.indexOf('b1 start')).toBeLessThan(log.indexOf('a1 end'));
    expect(locks.size).toBe(0);
  });

  it('passes an error on and still runs the work queued after it', async () => {
    const locks = new RunLocks();
    const failed = locks.run('a', async () => { throw new Error('boom'); });
    const next = locks.run('a', async () => 'ran');
    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ran');
    expect(locks.size).toBe(0);
  });
});

describe('concurrent review submissions', () => {
  let server: ReturnType<typeof testServer>;
  let cookie: string;
  beforeEach(async () => {
    server = testServer();
    cookie = await server.signUp('ba@example.org');
  });
  afterEach(() => rmSync(server.root, { recursive: true, force: true }));

  it('records every submission with its own id when three arrive at once', async () => {
    const { user } = await (await server.call('/api/auth/me', {}, cookie)).json();
    await server.store.ensureRun('clinic', 'r1', user.id);
    const run = runOf(server.store, 'clinic', 'r1');
    await run.writeSummary({ phase: 'build', status: 'done', rows: [] });
    await run.writeJson('model.json', { revision: 1, stopped: 'limit', openIssueIds: [], components: [], relationships: [] });
    await run.writeText('diagram.svg', '<svg/>');

    const send = (comment: string) => server.call('/api/cases/clinic/runs/r1/reviews', { body: { revision: 1, decision: 'reject', comment } }, cookie);
    const responses = await Promise.all(['one', 'two', 'three'].map(send));
    expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
    const ids = await Promise.all(responses.map(async (r) => (await r.json()).record.id));
    expect(new Set(ids).size).toBe(3);
    const log = await run.json('9-review/reviews.json');
    expect(log.reviews.map((r: { comment: string }) => r.comment).sort()).toEqual(['one', 'three', 'two']);
    const submissions = await run.ending('/output.json');
    expect(submissions.filter((a) => a.path.startsWith('9-review/')).map((a) => (a.value as { comment: string }).comment).sort()).toEqual(['one', 'three', 'two']);
  });
});
