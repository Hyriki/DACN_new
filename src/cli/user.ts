import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkEmail, checkName, checkPassword } from '../core/account.js';
import { hashPassword } from '../core/password.js';
import { openRunStore } from '../store/pg-run-store.js';
import { openUserStore } from '../store/pg-user-store.js';
import { UserExistsError } from '../store/user-store.js';

// pnpm user add <email> [--name <name>] [--password-stdin]
//   creates an account; asks for the password without echo, or reads it from stdin
// pnpm user list
// pnpm user claim <email>
//   gives every run without an owner (CLI runs, runs from before accounts) to that user
// (docs/adr/0004-accounts-and-per-user-data.md)

const USAGE = 'Usage: pnpm user add <email> [--name <name>] [--password-stdin] | pnpm user list | pnpm user claim <email>';

/** Everything on stdin, without the final line break. */
async function readStdin(): Promise<string> {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text.replace(/\r?\n$/, '');
}

/** One line from the terminal with echo off. */
function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    process.stderr.write(prompt);
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.resume();
    let value = '';
    const done = (error?: Error) => {
      input.setRawMode(false);
      input.pause();
      input.off('data', onData);
      process.stderr.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u0003' || ch === '\u0004') return done(new Error('cancelled'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    input.on('data', onData);
  });
}

async function readPassword(fromStdin: boolean): Promise<string> {
  if (fromStdin) return readStdin();
  if (!process.stdin.isTTY) throw new Error('stdin is not a terminal; pass the password with --password-stdin.');
  const first = await askHidden('Password: ');
  if ((await askHidden('Repeat password: ')) !== first) throw new Error('The passwords do not match.');
  return first;
}

async function add(args: string[]): Promise<number> {
  const at = args.indexOf('--name');
  const email = checkEmail(args.find((a, i) => !a.startsWith('--') && (at === -1 || i !== at + 1)));
  if (!email.ok) throw new Error(email.error);
  const name = checkName(at === -1 ? undefined : args[at + 1], email.value);
  if (!name.ok) throw new Error(name.error);
  const password = checkPassword(await readPassword(args.includes('--password-stdin')));
  if (!password.ok) throw new Error(password.error);
  const users = await openUserStore();
  try {
    const user = await users.createUser({ id: randomUUID(), email: email.value, name: name.value, passwordHash: await hashPassword(password.value), githubId: null, avatarUrl: null });
    console.log(`created ${user.email} (${user.name}), id ${user.id}`);
    return 0;
  } catch (error) {
    if (error instanceof UserExistsError) throw new Error(`An account with the email ${email.value} already exists.`);
    throw error;
  } finally {
    await users.close();
  }
}

async function list(): Promise<number> {
  const users = await openUserStore();
  try {
    const all = await users.listUsers();
    for (const u of all) console.log([u.id, u.email ?? '-', u.name, u.githubId ? `github:${u.githubId}` : '-', u.passwordHash ? 'password' : '-', u.createdAt].join('\t'));
    console.log(`${all.length} user(s)`);
    return 0;
  } finally {
    await users.close();
  }
}

async function claim(args: string[]): Promise<number> {
  const email = checkEmail(args[0]);
  if (!email.ok) throw new Error(email.error);
  const users = await openUserStore();
  const runs = await openRunStore();
  try {
    const user = await users.userByEmail(email.value);
    if (!user) throw new Error(`No account has the email ${email.value}.`);
    console.log(`${await runs.claimUnownedRuns(user.id)} run(s) without an owner now belong to ${user.email}`);
    return 0;
  } finally {
    await Promise.all([users.close(), runs.close()]);
  }
}

async function main(): Promise<number> {
  const [command, ...args] = process.argv.slice(2);
  process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
  try {
    if (command === 'add') return await add(args);
    if (command === 'list') return await list();
    if (command === 'claim' && args.length === 1) return await claim(args);
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  console.error(USAGE);
  return 2;
}

process.exitCode = await main();
