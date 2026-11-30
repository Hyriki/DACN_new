// What a new account must look like, for sign-up in the UI and `pnpm user add` alike
// (docs/adr/0004-accounts-and-per-user-data.md). Messages are shown to the user as they are.

export const MIN_PASSWORD = 8;
/** scrypt takes any length; a cap keeps a request from making it hash megabytes. */
export const MAX_PASSWORD = 1024;
export const MAX_NAME = 80;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AccountField = 'email' | 'password' | 'name';
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string; field: AccountField };

/** Trimmed and lower-cased: one address, one account. */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export function checkEmail(raw: unknown): Checked<string> {
  const email = typeof raw === 'string' ? normalizeEmail(raw) : '';
  return EMAIL.test(email) && email.length <= 254 ? { ok: true, value: email } : { ok: false, error: 'Enter a valid email address.', field: 'email' };
}

export function checkPassword(raw: unknown): Checked<string> {
  if (typeof raw !== 'string' || raw.length < MIN_PASSWORD) return { ok: false, error: `Password must be at least ${MIN_PASSWORD} characters.`, field: 'password' };
  if (raw.length > MAX_PASSWORD) return { ok: false, error: `Password must be at most ${MAX_PASSWORD} characters.`, field: 'password' };
  return { ok: true, value: raw };
}

/** A display name of 1-80 characters; absent or blank: what comes before the @ of the email. */
export function checkName(raw: unknown, email: string): Checked<string> {
  if (raw !== undefined && raw !== null && typeof raw !== 'string') return { ok: false, error: 'Name must be text.', field: 'name' };
  const name = (raw ?? '').trim();
  if (name === '') return { ok: true, value: email.split('@')[0]!.slice(0, MAX_NAME) };
  return name.length <= MAX_NAME ? { ok: true, value: name } : { ok: false, error: `Name must be at most ${MAX_NAME} characters.`, field: 'name' };
}

/** Email, password and name of a sign-up, checked in that order; the first problem is reported. */
export function checkSignup(body: { email?: unknown; password?: unknown; name?: unknown }): Checked<{ email: string; password: string; name: string }> {
  const email = checkEmail(body.email);
  if (!email.ok) return email;
  const password = checkPassword(body.password);
  if (!password.ok) return password;
  const name = checkName(body.name, email.value);
  if (!name.ok) return name;
  return { ok: true, value: { email: email.value, password: password.value, name: name.value } };
}
