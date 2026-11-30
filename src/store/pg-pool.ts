import pg from 'pg';

// A connection pool whose tables exist: `sql` (only `create ... if not exists` and
// `alter table ... add column if not exists`) runs when the pool opens. No migration tool
// (docs/adr/0002-runs-in-postgresql.md). `schema` keeps a test apart from real data.

export async function openPool(url: string, sql: string, schema?: string): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString: url, max: 4, ...(schema ? { options: `-c search_path=${schema}` } : {}) });
  try {
    await pool.query(sql);
  } catch (error) {
    await pool.end();
    const where = url.replace(/\/\/[^@/]*@/, '//');
    throw new Error(`PostgreSQL is not usable at ${where} (DATABASE_URL): ${(error as Error).message}. Create the database with \`pnpm db init\`.`);
  }
  return pool;
}
