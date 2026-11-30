import type { User } from '../api/types';

/** Two letters for a user without a picture: "Truong Sang" → "TS", "ana@x.io" → "AN". */
export function initials(user: Pick<User, 'name' | 'email'>): string {
  const words = (user.name || user.email || '').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? `${words[0]![0]}${words[words.length - 1]![0]}` : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
