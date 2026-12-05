import pg from 'pg';

// A connection pool whose tables exist: `sql` (only `create ... if not exists` and
// `alter table ... add column if not exists`) runs when the pool opens. No migration tool
// (docs/adr/0002-runs-in-postgresql.md). `schema` keeps a test apart from real data.

/**
 * Key of the advisory lock taken around the DDL. Two processes opening a store at once (two
 * `run-case` started together) otherwise race on the catalog and one gets `deadlock detected`.
 */
export const SCHEMA_LOCK_KEY = 0x44_41_43_4e; // 'DACN'

const DEADLOCK = '40P01';
const isDeadlock = (error: unknown) => (error as { code?: string } | null)?.code === DEADLOCK;

interface SchemaClient {
  query(sql: string, params?: unknown[]): Promise<unknown>;
  release(): void;
}

/**
 * Runs `sql` in one transaction that first takes a transaction-level advisory lock, so the DDL of
 * concurrent openers runs one after the other. A deadlock with some other session is retried
 * `retries` times; any other error is thrown at once.
 */
export async function createSchema(pool: { connect(): Promise<SchemaClient> }, sql: string, retries = 1): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [SCHEMA_LOCK_KEY]);
      await client.query(sql);
      await client.query('commit');
      return;
    } catch (error) {
      await client.query('rollback').catch(() => {});
      if (!isDeadlock(error) || attempt >= retries) throw error;
    } finally {
      client.release();
    }
  }
}

export async function openPool(url: string, sql: string, schema?: string): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString: url, max: 4, ...(schema ? { options: `-c search_path=${schema}` } : {}) });
  try {
    await createSchema(pool, sql);
  } catch (error) {
    await pool.end();
    const where = url.replace(/\/\/[^@/]*@/, '//');
    throw new Error(`PostgreSQL is not usable at ${where} (DATABASE_URL): ${(error as Error).message}. Create the database with \`pnpm db init\`.`);
  }
  return pool;
}
