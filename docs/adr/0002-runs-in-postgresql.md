# ADR 0002: Store runs in PostgreSQL instead of the `runs/` directory

Status: Accepted · Date: 2026-11-29

## Context

Since 2026-11-11 each run has been a directory `runs/<case>/<run>/` of JSON files, following the rule "end-to-end first, infrastructure later". That rule's condition has been met: `clinic` and `mama-crm` run end-to-end to SVG, and steps 0–9 and the UI exist. The "Chưa chốt" (open questions) section of `CLAUDE.md` left open whether revisions are stored in files or a database. On 2026-11-29 the project author chose PostgreSQL, with the database fully replacing files for runs rather than keeping both side by side.

## Decision

1. **Two tables, no ORM, no migration tool.** `runs` (case, run id, status, phase, pid, timestamps, `summary`) and `artefacts` (case, run id, `path`, `json` or `text`). The schema is created with `create table if not exists` every time the store is opened; columns are only added, existing ones are never changed.
2. **An artefact's `path` keeps the old file path** (`5-interactions/rev-1/output.json`, `model.json`, `diagram.svg`, `console.log`). The README's "Where to fix what" table and the rule "the first wrong artefact points to the fix" do not change.
3. **Type `json`, not `jsonb`.** `json` keeps the text exactly as written, so the LLM's raw response and the key order of the model read back exactly as they were written. No query yet needs a `jsonb` index.
4. **Steps do not know about the database.** A step still writes to `artefactDir`. For a run, that is an operating-system temporary directory (`src/store/scratch.ts`); the pipeline reads it back and saves it into `artefacts` after every step (including when the step throws or is stopped with SIGTERM), then deletes it. As a result `src/llm/` and `src/steps/`, along with all of their tests, are unchanged.
5. **One `RunStore` interface** (`src/store/run-store.ts`) with two implementations: PostgreSQL for the pipeline and server, and an in-memory one for tests. `pnpm test` needs no database.
6. **Still files:** `cases/` (input, gold), `.cache/` (LLM cache, `pnpm render` output), and `out/` (artefacts of per-step live tests and measurement scripts). These are not runs of a case.

## Consequences

- A running PostgreSQL is required to use `run-case` and the UI; `DATABASE_URL` lives in `.env`, and `pnpm db init` creates the database.
- The 36 old file-based runs (29 clinic, 7 mama-crm) were copied into the database on 2026-11-29 and checked file by file against the database copy (3,128 files, no mismatch); the `runs/` directory and the copy command were then deleted.
- If the `run-case` process is hard-killed (SIGKILL, power loss) in the middle of a step, the artefacts of the step that was running stay in the temporary directory and do not reach the database. Steps that had finished are already saved.
- The run list in the UI reads each run's `summary`, `model.json` and review with separate queries. This is fast enough for a few dozen runs on a local machine; if it gets slow, add columns to `runs` without changing the structure.

## Alternative considered

Writing directly from `callStructured` and from each step into the database (without the temporary directory) would close the gap in the third consequence, but it would change the signature of every step and require rewriting the tests of `src/llm/` and the 7 LLM steps. Not done, because the benefit is small compared with the risk of breaking steps that have already run live.
