import { ApiError } from '../api/client';
import { isRunId } from './routes';

// What useAppData.ts loads is stored with the address it was loaded for, and shown only while the
// address is still that one: after a switch from run A to run B, nothing of A reaches B's screens
// (nor A's revision or issue ids B's buttons would post).

/** Something loaded for one address; `missing` when the server says it does not exist. */
export interface Keyed<T> {
  key: string;
  value: T | null;
  missing: boolean;
}

/** The key of the run in the address, or null when the address names no run. */
export const runKey = (caseName: string | null, run: string | null): string | null =>
  caseName && isRunId(run) ? `${caseName}/${run}` : null;

/** The key of the page in the address: an error belongs to the page it happened on. */
export const pageKey = (caseName: string | null, run: string | null) => `${caseName ?? ''}/${run ?? ''}`;

/** What was loaded, when it was loaded for `key`; null otherwise. */
export const shownFor = <T>(loaded: Keyed<T> | null, key: string | null): Keyed<T> | null =>
  loaded !== null && key !== null && loaded.key === key ? loaded : null;

/** The server does not know the case or run the address names (400: a name it would never accept). */
export const isNotFound = (cause: unknown) => cause instanceof ApiError && (cause.status === 404 || cause.status === 400);

export interface PageError {
  key: string;
  message: string;
}

/**
 * The error to show on the page `key`: one of another page is not shown, and one the user closed
 * stays closed when polling meets the same failure again.
 */
export function shownError(error: PageError | null, closed: PageError | null, key: string): string | null {
  if (!error || error.key !== key) return null;
  if (closed && closed.key === error.key && closed.message === error.message) return null;
  return error.message;
}
