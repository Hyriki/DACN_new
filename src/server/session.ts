import { createHash, randomBytes } from 'node:crypto';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { PublicUser, User, UserStore } from '../store/user-store.js';

// Sessions (docs/adr/0004-accounts-and-per-user-data.md): a random 32-byte token in the httpOnly
// cookie cms_session; the store keeps only its SHA-256, so a copy of the database signs no one in.

export const SESSION_COOKIE = 'cms_session';
export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

/** Hono's environment of the app: the signed-in user of the request, set by requireUser (guard.ts). */
export type AppEnv = { Variables: { user: PublicUser } };

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
export const newToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

/** https, directly or behind a proxy that says so: only then is a cookie marked Secure. */
export const isHttps = (c: Context): boolean => new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https';

/** Creates a session for the user and sets its cookie on the response. */
export async function startSession(c: Context, users: UserStore, user: User, now: Date): Promise<void> {
  const token = newToken();
  const expires = new Date(now.getTime() + SESSION_MS);
  await users.createSession(hashToken(token), user.id, expires);
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', secure: isHttps(c), maxAge: SESSION_MS / 1000, expires });
}

/** The user of the request's session cookie, or null (no cookie, unknown or expired session). */
export async function sessionUser(c: Context, users: UserStore, now: Date): Promise<User | null> {
  const token = getCookie(c, SESSION_COOKIE);
  return token ? users.sessionUser(hashToken(token), now) : null;
}

/** Deletes the request's session, if any, and clears the cookie. */
export async function endSession(c: Context, users: UserStore): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await users.deleteSession(hashToken(token));
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: isHttps(c), httpOnly: true, sameSite: 'Lax' });
}
