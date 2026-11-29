import { fileURLToPath } from 'node:url';
import { createDatabase, databaseUrl, openRunStore } from '../store/pg-run-store.js';

// pnpm db init   creates the database of DATABASE_URL when it is missing, and its tables.
// Safe to run again: an existing database and existing tables are left as they are.

async function main(): Promise<number> {
  if (process.argv[2] !== 'init') {
    console.error('Usage: pnpm db init');
    return 2;
  }
  process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
  const url = databaseUrl();
  const created = await createDatabase(url);
  await (await openRunStore()).close();
  console.log(`${created ? 'created' : 'found'} ${url.replace(/\/\/[^@/]*@/, '//')}; tables runs and artefacts are in place`);
  return 0;
}

process.exitCode = await main();
