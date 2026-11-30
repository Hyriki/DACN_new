# ADR 0004: Accounts, sessions and per-user cases and runs

Status: Accepted · Date: 2026-11-29

## Context

Until 2026-11-29 the UI had no accounts: anyone who could open `http://127.0.0.1:8787` saw every case and every run. The project author decided that the platform has many accounts with self sign-up, that a user signs in with email and password or with GitHub, and that cases and runs are separated per user. The stack rules of `CLAUDE.md` still hold: no new dependency, no ORM, no migration tool, `cases/` stays files.

## Decision

1. **Three tables beside `runs` and `artefacts`**, created by the store when it opens (`create table if not exists`, as in ADR 0002): `users` (id, unique nullable email, name, nullable `password_hash`, unique nullable `github_id`, `avatar_url`), `sessions` (`token_hash`, `user_id` → users on delete cascade, `expires_at`) and `case_owners` (`case_name` → `owner_id`). `runs` gains a nullable `owner_id`. One `UserStore` interface (`src/store/user-store.ts`) with a PostgreSQL and an in-memory implementation, like `RunStore`.
2. **Passwords** are hashed with `crypto.scrypt` (N=16384, r=8, p=1, 16-byte random salt), stored as `scrypt$N$r$p$salt$hash` and compared with `timingSafeEqual`. Emails are trimmed and lower-cased. An unknown email still costs one scrypt.
3. **Sessions** are a random 32-byte token in the httpOnly cookie `cms_session` (SameSite=Lax, Path=/, Secure on https, 30 days). Only `sha256(token)` is stored; an expired session is rejected and deleted when it is next used. Sign-out deletes the row.
4. **Every `/api` route needs a session** except `/api/auth/*` and `/api/health`. A request that changes something must be `application/json` and, when it has an `Origin`, come from the request's own host (or `APP_URL`); otherwise 403. After 5 failed sign-ins for an email within 15 minutes, sign-in for that email answers 429 for the rest of that window; an address gets a wide limit of 50, because on a local install or behind a proxy every browser shares one address (in memory, forgotten on restart).
5. **GitHub sign-in** is an OAuth App, enabled only when `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are set. The state is a random value in a 10-minute httpOnly cookie. The callback finds the user by GitHub id, else links the account whose email equals GitHub's primary *verified* email, else creates a user.
6. **Per-user data.** A run started from the UI is created with its owner before the job starts; `run-case` does not know about users. A case created from the UI gets a `case_owners` row before its `input.json` is written. A case without a row is a shipped example: every user sees it and runs it, but sees only their own runs of it. Another user's case or run, and a run without an owner, answer 404 to every route. Case names stay globally unique.
7. **One job at a time on the whole server** stays (the provider allows one request at a time). Only the owner of the active job sees it; everyone else gets `busy: true`, `job: null`, and a 409 that names no case or run. The name of a CLI run (`external`) is never returned.

## Consequences

- Runs that existed before this ADR, and every run made with `pnpm run-case`, have no owner and are visible to nobody until `pnpm user claim <email>` gives them to one account. Accounts can also be made with `pnpm user add <email>`.
- The server binds to 127.0.0.1, so every browser on the machine has the same address; the address limit is therefore wide (50) and only slows a guessing script, while the per-email limit protects each account. Both live in `src/server/auth-routes.ts` and `src/server/app.ts`.
- The app has no account deletion. `runs.owner_id` has no foreign key (the run store does not depend on the account tables); a user deleted by hand leaves runs that nobody sees.
- The UI must send `Content-Type: application/json` on every POST, including sign-out and stopping a job.
- A copy of the database signs no one in (token hashes only), but it holds password hashes; keep it private as before.
