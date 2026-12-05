import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { createSchema } from './pg-pool.js';
import { databaseUrl, PgRunStore } from './pg-run-store.js';
import { PgUserStore } from './pg-user-store.js';

/** A pool whose clients record every statement as `<attempt>:<sql>`; `fail` may throw instead. */
function fakePool(fail: (sql: string, attempt: number) => Error | undefined = () => undefined) {
  const log: string[] = [];
  let attempt = -1;
  let released = 0;
  const pool = {
    connect: async () => {
      const mine = ++attempt;
      return {
        query: async (sql: string) => {
          log.push(`${mine}:${sql}`);
          const error = fail(sql, mine);
          if (error) throw error;
        },
        release: () => void released++,
      };
    },
  };
  return { pool, log, released: () => released };
}
const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
const LOCK = 'select pg_advisory_xact_lock($1)';

describe('createSchema', () => {
  it('runs the DDL in one transaction after taking the advisory lock', async () => {
    const { pool, log, released } = fakePool();
    await createSchema(pool, 'create t');
    expect(log).toEqual(['0:begin', `0:${LOCK}`, '0:create t', '0:commit']);
    expect(released()).toBe(1);
  });

  it('rolls back and retries once on a deadlock', async () => {
    const { pool, log, released } = fakePool((sql, attempt) => (attempt === 0 && sql === 'create t' ? deadlock : undefined));
    await createSchema(pool, 'create t');
    expect(log).toEqual(['0:begin', `0:${LOCK}`, '0:create t', '0:rollback', '1:begin', `1:${LOCK}`, '1:create t', '1:commit']);
    expect(released()).toBe(2);
  });

  it('gives up after the retry, and throws any other error at once', async () => {
    const again = fakePool((sql) => (sql === 'create t' ? deadlock : undefined));
    await expect(createSchema(again.pool, 'create t')).rejects.toBe(deadlock);
    expect(again.log.filter((l) => l.endsWith('create t'))).toHaveLength(2);
    expect(again.released()).toBe(2);

    const denied = Object.assign(new Error('permission denied'), { code: '42501' });
    const once = fakePool((sql) => (sql === 'create t' ? denied : undefined));
    await expect(createSchema(once.pool, 'create t')).rejects.toBe(denied);
    expect(once.log).toEqual(['0:begin', `0:${LOCK}`, '0:create t', '0:rollback']);
  });
});

// Against the database of DATABASE_URL, in a schema of its own; skipped when it cannot be reached.
const url = databaseUrl();
const schema = `test_pool_${process.pid}_${Date.now()}`;
const admin = async <T>(work: (client: pg.Client) => Promise<T>): Promise<T> => {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1500 });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
};
const reachable = await admin(async () => true).catch(() => false);

describe.skipIf(!reachable)('openPool on PostgreSQL', () => {
  afterAll(async () => {
    await admin((c) => c.query(`drop schema if exists "${schema}" cascade`));
  });

  it('opens several stores at once on an empty schema without a deadlock', async () => {
    await admin((c) => c.query(`create schema "${schema}"`));
    const stores = await Promise.all([
      PgRunStore.open(url, schema), PgRunStore.open(url, schema), PgRunStore.open(url, schema),
      PgUserStore.open(url, schema), PgUserStore.open(url, schema),
    ]);
    try {
      const [first, second] = stores as [PgRunStore, PgRunStore];
      await first.ensureRun('clinic', 'r1');
      expect(await second.hasRun('clinic', 'r1')).toBe(true);
    } finally {
      await Promise.all(stores.map((s) => s.close()));
    }
  });
});
