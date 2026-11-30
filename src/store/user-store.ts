// Accounts, sessions and who owns which case (docs/adr/0004-accounts-and-per-user-data.md).
// Two stores, like the run store: PostgreSQL (pg-user-store.ts) for the server and the CLI, and
// one in memory (memory-user-store.ts) for tests. A session is kept only as the SHA-256 of its
// token; the token itself lives in the browser's cookie.
// Cases stay files in cases/; a case created from the UI has a row in case_owners. A case without
// a row is a shipped example that every user sees.

export interface User {
  id: string;
  /** Lower-cased; null for a GitHub account whose GitHub email is not verified. */
  email: string | null;
  name: string;
  /** scrypt hash (core/password.ts); null for an account that signs in with GitHub only. */
  passwordHash: string | null;
  githubId: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export type NewUser = Omit<User, 'createdAt'>;

/** createUser on an email or GitHub id that another account has. */
export class UserExistsError extends Error {
  constructor() {
    super('An account with this email already exists.');
  }
}

export interface UserStore {
  /** Throws UserExistsError when the email or GitHub id is taken. */
  createUser(user: NewUser): Promise<User>;
  userById(id: string): Promise<User | null>;
  userByEmail(email: string): Promise<User | null>;
  userByGithubId(githubId: string): Promise<User | null>;
  /** Links a GitHub account to an existing user; the avatar is kept when GitHub has none. */
  linkGithub(userId: string, githubId: string, avatarUrl: string | null): Promise<void>;
  listUsers(): Promise<User[]>;

  createSession(tokenHash: string, userId: string, expiresAt: Date): Promise<void>;
  /** The user of a session that has not expired at `now`; an expired session is deleted. */
  sessionUser(tokenHash: string, now: Date): Promise<User | null>;
  deleteSession(tokenHash: string): Promise<void>;

  /** case name → owner id, for the cases created from the UI. */
  caseOwners(): Promise<Map<string, string>>;
  caseOwner(caseName: string): Promise<string | null>;
  /** Records the owner of a new case; false when the name already has an owner. */
  claimCase(caseName: string, ownerId: string): Promise<boolean>;
  /** Forgets the owner of a case that was not written after all. */
  releaseCase(caseName: string, ownerId: string): Promise<void>;
  close(): Promise<void>;
}

/** What the API shows of a user: never the password hash or the GitHub id. */
export const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl });
export type PublicUser = ReturnType<typeof publicUser>;
