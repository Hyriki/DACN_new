import { rmSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { isLocalAppUrl } from './app.js';
import { LoginLimiter } from './rate-limit.js';
import { hashToken } from './session.js';
import { cookieOf, testServer } from './test-kit.js';

// Accounts and sessions through the API (docs/adr/0004-accounts-and-per-user-data.md): sign-up,
// sign-in, sign-out, the session cookie, the brute-force limit and the CSRF check.

let server: ReturnType<typeof testServer>;
const open = (...args: Parameters<typeof testServer>) => (server = testServer(...args));
afterEach(() => rmSync(server.root, { recursive: true, force: true }));
const json = async (res: Response | Promise<Response>) => (await res).json();

describe('sign-up, sign-in and sign-out', () => {
  it('says which sign-in methods there are and answers the health check without a session', async () => {
    const { call } = open();
    expect(await json(call('/api/auth/providers'))).toEqual({ password: true, github: false });
    expect(await json(call('/api/health'))).toEqual({ ok: true });
    const withGithub = testServer([], { github: { clientId: 'id', clientSecret: 'secret' } });
    expect(await json(withGithub.call('/api/auth/providers'))).toEqual({ password: true, github: true });
    rmSync(withGithub.root, { recursive: true, force: true });
  });

  it('answers 401 on every other route without a session', async () => {
    const { call } = open();
    for (const [path, init] of [['/api/cases', {}], ['/api/cases/clinic/runs', {}], ['/api/cases/clinic/runs', { body: {} }], ['/api/job/stop', { body: {} }], ['/api/auth/me', {}]] as const) {
      const res = await call(path, init);
      expect(res.status, path).toBe(401);
      expect(await res.json()).toEqual({ error: 'not signed in' });
    }
  });

  it('keeps no-account demo sign-in disabled by default', async () => {
    const { call } = open();
    expect((await call('/api/auth/demo')).status).toBe(404);
  });

  it('creates a local demo session only when explicitly enabled', async () => {
    const { call, users } = open([], { localDemoAuth: true });
    const response = await call('/api/auth/demo');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    const cookie = cookieOf(response)!;
    expect(await json(call('/api/auth/me', {}, cookie))).toMatchObject({
      user: { id: 'local-demo', email: 'demo@local.test', name: 'Local demo' },
    });
    expect(await users.userById('local-demo')).toMatchObject({ passwordHash: null });
  });

  it('refuses demo sign-in when APP_URL is not a local address, even when enabled', async () => {
    const local = testServer([], { localDemoAuth: true, appUrl: 'http://127.0.0.1:8787' });
    expect((await local.call('/api/auth/demo')).status).toBe(302);
    rmSync(local.root, { recursive: true, force: true });
    const { call, users } = open([], { localDemoAuth: true, appUrl: 'https://dacn.example.org' });
    expect((await call('/api/auth/demo')).status).toBe(404);
    expect(await users.userById('local-demo')).toBeNull();
  });

  it('treats only loopback hosts as local', () => {
    for (const url of [undefined, '', 'http://localhost:8787', 'http://127.0.0.1', 'http://[::1]:8787', 'http://app.localhost']) expect(isLocalAppUrl(url), String(url)).toBe(true);
    for (const url of ['https://dacn.example.org', 'http://10.0.0.5', 'http://localhost.example.org', 'not a url']) expect(isLocalAppUrl(url), url).toBe(false);
  });

  it('signs up with a normalised email and a default name, and sets an httpOnly session cookie', async () => {
    const { call, users } = open();
    const res = await call('/api/auth/signup', { body: { email: '  BA@Example.ORG ', password: 'long enough' } });
    expect(res.status).toBe(201);
    const { user } = await res.json();
    expect(user).toEqual({ id: expect.any(String), email: 'ba@example.org', name: 'ba', avatarUrl: null });
    const line = res.headers.getSetCookie().find((l) => l.startsWith('cms_session='))!;
    expect(line).toMatch(/HttpOnly/);
    expect(line).toMatch(/SameSite=Lax/);
    expect(line).toMatch(/Path=\//);
    expect(line).toMatch(/Max-Age=2592000/);
    expect(line).not.toMatch(/Secure/);
    const cookie = cookieOf(res)!;
    expect(await json(call('/api/auth/me', {}, cookie))).toEqual({ user });
    // Only the hash of the token is stored.
    const token = cookie.split('=')[1]!;
    expect(await users.sessionUser(token, new Date())).toBeNull();
    expect((await users.sessionUser(hashToken(token), new Date()))?.id).toBe(user.id);
    expect((await users.userById(user.id))?.passwordHash).toMatch(/^scrypt\$16384\$8\$1\$[^$]+\$[^$]+$/);
  });

  it('marks the cookie Secure when the request is https', async () => {
    const { app } = open();
    const res = await app.request('https://cms.example.org/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: '12345678' }) });
    expect(res.status).toBe(201);
    expect(res.headers.getSetCookie().find((l) => l.startsWith('cms_session='))).toMatch(/Secure/);
  });

  it('refuses a bad sign-up with the field to blame, and a second account for one email', async () => {
    const { call } = open();
    const bad = async (body: unknown) => {
      const res = await call('/api/auth/signup', { body });
      expect(res.status).toBe(400);
      return res.json();
    };
    expect(await bad({ email: 'not-an-email', password: '12345678' })).toEqual({ error: 'Enter a valid email address.', field: 'email' });
    expect(await bad({ password: '12345678' })).toMatchObject({ field: 'email' });
    expect(await bad({ email: 'a@b.co', password: '1234567' })).toEqual({ error: 'Password must be at least 8 characters.', field: 'password' });
    expect(await bad({ email: 'a@b.co', password: '12345678', name: 'x'.repeat(81) })).toMatchObject({ field: 'name' });
    expect(await bad(null)).toMatchObject({ field: 'email' });

    expect((await call('/api/auth/signup', { body: { email: 'a@b.co', password: '12345678', name: '  Ann  ' } })).status).toBe(201);
    const twice = await call('/api/auth/signup', { body: { email: 'A@B.CO', password: 'another one' } });
    expect(twice.status).toBe(409);
    expect(await twice.json()).toEqual({ error: 'An account with this email already exists.' });
  });

  it('signs in with the right password only, and signs out', async () => {
    const { call, signUp } = open();
    await signUp('ba@example.org', 'correct horse', 'BA');
    const wrong = await call('/api/auth/login', { body: { email: 'ba@example.org', password: 'wrong horse' } });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: 'Wrong email or password.' });
    expect(cookieOf(wrong)).toBeNull();
    expect((await call('/api/auth/login', { body: { email: 'nobody@example.org', password: 'correct horse' } })).status).toBe(401);

    const ok = await call('/api/auth/login', { body: { email: ' BA@example.org', password: 'correct horse' } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).user).toMatchObject({ email: 'ba@example.org', name: 'BA' });
    const cookie = cookieOf(ok)!;
    expect((await call('/api/cases', {}, cookie)).status).toBe(200);

    const out = await call('/api/auth/logout', { body: {} }, cookie);
    expect(await out.json()).toEqual({ ok: true });
    expect(out.headers.getSetCookie().find((l) => l.startsWith('cms_session='))).toMatch(/Max-Age=0/);
    expect((await call('/api/cases', {}, cookie)).status).toBe(401);
    // Without a session, too.
    expect((await call('/api/auth/logout', { body: {} })).status).toBe(200);
  });

  it('rejects an expired session and deletes it', async () => {
    let now = new Date('2026-11-29T10:00:00Z');
    const { signUp, call, users } = open(['clinic'], { now: () => now });
    const cookie = await signUp('ba@example.org');
    now = new Date('2026-12-28T10:00:00Z');
    expect((await call('/api/cases', {}, cookie)).status).toBe(200);
    now = new Date('2026-12-29T10:00:01Z');
    expect((await call('/api/cases', {}, cookie)).status).toBe(401);
    now = new Date('2026-11-29T10:00:00Z');
    expect(await users.sessionUser(hashToken(cookie.split('=')[1]!), now)).toBeNull();
  });
});

describe('brute force', () => {
  it('blocks an email after 5 failed sign-ins for the rest of 15 minutes', async () => {
    let t = 0;
    const { call, signUp } = open(['clinic'], { limiter: new LoginLimiter(5, 15 * 60 * 1000, () => t) });
    await signUp('ba@example.org', 'correct horse');
    const login = (password: string, email = 'ba@example.org') => call('/api/auth/login', { body: { email, password } });
    for (let i = 0; i < 5; i++) expect((await login('wrong horse')).status).toBe(401);
    t = 14 * 60 * 1000;
    const blocked = await login('correct horse');
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toMatch(/Too many/);
    t = 15 * 60 * 1000 + 1;
    expect((await login('correct horse')).status).toBe(200);
  });

  it('does not lock out other emails on a shared address until the wide address limit', async () => {
    const { call, signUp } = open(['clinic'], { ipLimiter: new LoginLimiter(8) });
    await signUp('ba@example.org', 'correct horse');
    const login = (email: string, password: string) => call('/api/auth/login', { body: { email, password } });
    for (let i = 0; i < 5; i++) expect((await login(`x${i}@example.org`, 'wrong horse')).status).toBe(401);
    expect((await login('ba@example.org', 'correct horse')).status).toBe(200);
    for (let i = 5; i < 8; i++) expect((await login(`x${i}@example.org`, 'wrong horse')).status).toBe(401);
    expect((await login('ba@example.org', 'correct horse')).status).toBe(429);
  });
});

describe('cross-site requests', () => {
  it('refuses a change that is not JSON or comes from another origin', async () => {
    const { call, signUp, jobs } = open();
    const cookie = await signUp('ba@example.org');
    const start = (headers: Record<string, string>) => call('/api/cases/clinic/runs', { body: {}, headers }, cookie);
    expect((await start({ 'Content-Type': 'text/plain' })).status).toBe(403);
    expect((await start({ 'Content-Type': 'application/x-www-form-urlencoded' })).status).toBe(403);
    expect((await start({ 'Content-Type': 'application/json', Origin: 'http://evil.example' })).status).toBe(403);
    expect((await start({ 'Content-Type': 'application/json', Origin: 'null' })).status).toBe(403);
    expect(await json(start({ 'Content-Type': 'text/plain' }))).toEqual({ error: 'This request is not allowed.' });
    expect(jobs.started).toEqual([]);
    expect((await call('/api/auth/login', { body: { email: 'ba@example.org', password: 'correct horse' }, headers: { 'Content-Type': 'text/plain' } })).status).toBe(403);
    expect((await call('/api/auth/logout', { method: 'POST' }, cookie)).status).toBe(403);
    expect((await start({ 'Content-Type': 'application/json; charset=utf-8', Origin: 'http://localhost' })).status).toBe(201);
  });
});
