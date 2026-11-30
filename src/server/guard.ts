import type { MiddlewareHandler } from 'hono';
import { publicUser, type UserStore } from '../store/user-store.js';
import { sessionUser, type AppEnv } from './session.js';

// What every /api request passes before a route sees it (docs/adr/0004-accounts-and-per-user-data.md).

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cross-site request forgery: a request that changes something must be JSON (a plain HTML form
 * cannot send that) and, when the browser says where it comes from, come from this site.
 */
export function csrfGuard(appUrl?: string): MiddlewareHandler {
  const appOrigin = appUrl ? new URL(appUrl).origin : null;
  return async (c, next) => {
    if (SAFE.has(c.req.method)) return next();
    const type = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    const origin = c.req.header('origin');
    const host = c.req.header('host') ?? new URL(c.req.url).host;
    const sameSite = (o: string) => {
      try {
        return new URL(o).host === host || new URL(o).origin === appOrigin;
      } catch {
        return false;
      }
    };
    if (type !== 'application/json' || (origin !== undefined && !sameSite(origin))) return c.json({ error: 'This request is not allowed.' }, 403);
    return next();
  };
}

/** Routes open without a session: signing in itself, and the health check. */
const open = (path: string) => path === '/api/health' || path.startsWith('/api/auth/');

/** Every other /api route needs a session; its user is `c.get('user')`. */
export function requireUser(users: UserStore, now: () => Date): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (open(c.req.path)) return next();
    const user = await sessionUser(c, users, now());
    if (!user) return c.json({ error: 'not signed in' }, 401);
    c.set('user', publicUser(user));
    return next();
  };
}
