# ADR 0006: Stage 4.5 (quantum identification) inside this repository

Status: Accepted · Date: 2026-12-03

## Context

Stage 4.5 ran in Quantum Studio, a separate Python/Streamlit app (repository `Achitechture-suggestive-system/quantumn-sync-char`, DACN flow on branch `feat/dacn-component-import`, commit `30f8f19`). DACN wrote a JSON package to a shared folder, showed Studio in an iframe and read a receipt back (`src/pipeline/quantum-handoff.ts`). The project author decided (2026-12-03) that requirement → component → deployment is one pipeline in this repository with one UI from start to end, and chose to port the Studio core to TypeScript, limited to the six steps of the DACN flow. Studio's importer also ignored the relationship mode and data policy that ADR 0005 added.

## Decision

1. **One step folder, `src/steps/11-quantum/`**, code only except two LLM calls; run artefacts under `11-quantum/rev-<n>/`. The shared folder, package, receipt and iframe go away. Stage 4.6 reads the confirmed selection from the run.
2. **Problem from the accepted revision.** Components of the model except external systems (they are not deployed by this system; an edge to one costs nothing). Edges = relationships with their mode (`sync`/`async`/`unknown` → `SYNC`/`ASYNC`/`UNKNOWN`; a known mode without a source requirement becomes `UNKNOWN`), weight 1. Stores = step 2 data items on the components holding an operation that reads or writes them (as `pipeline/style-profile.ts`). Characteristic labels = step 6 architectural characteristics mapped to ISO/IEC 25010 by a fixed table, label `"<ISO> · <characteristic id>"`.
3. **Steps 2–5 are one review per round**, prefilled from DACN instead of Studio's assist LLM call (steps 5 and 6 already propose modes and characteristics): the reviewer confirms or changes edge modes, applies or defers each label, confirms each `keep_shared` store as a hard KEEP_SHARED rule (unconfirmed, `splittable` and `unknown` stores only cost a data split), may add keep_apart pairs, and records the round (actor, rationale). Step 2's mapping is shown, not optimised (as in Studio).
4. **Solver as in Studio** (five axes, `J = 3·f0 + 6·f1 + f2 + 2·(f3 + f4)`, Pareto, `SYNC_FIRST` ranking, ids `P###` by restricted-growth enumeration up to 8 components). Above 8: must-link closure into blocks, exact enumeration over blocks up to 11 (global frontier, better than Studio's CP-SAT pool), bounded search above that, reported `FEASIBLE`, never `INFEASIBLE` on a timeout. INFEASIBLE is explained by the shortest co-location chain between the ends of a keep_apart pair.
5. **Step 6**: solver candidates plus one LLM call proposing partitions (record-level isolation), and the quantum count: one LLM call proposes counts citing the Chapter 4 rules, a guard caps each count at the SYNC-cluster bound **and then at the bound with UNKNOWN edges counted as SYNC** (Studio stops after the first cap, contrary to its own docstring), code builds options A/B/C, the reviewer picks or edits one, the guard rechecks it, and the reviewer confirms. Any later change to the round makes the selection `STALE`. Up to 5 rounds with feedback.

## Consequences

- Parity with Studio is tested on fixtures produced by running Studio's own code (`knowledge/quantum/parity/`), except the guard fix of point 5.
- The UI's 4.5 screens are React screens of this app; `pnpm ui` starts nothing else and Python is not needed.
- Report section 4.5 and Table 4.3 must describe these steps; until then this ADR records the design.
- Removed: `src/pipeline/quantum-handoff.ts`, its routes and screens, and `QUANTUM_HANDOFF_DIR`.
