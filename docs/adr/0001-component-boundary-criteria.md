# ADR 0001: Shared definitions and component boundary criteria in the prompts

Status: Accepted · Date: 2026-11-19

## Context

A review of 7 clinic runs on 2026-11-18 and 2026-11-19 (Kimi K3 and Claude Opus 5.5) showed that most accuracy errors came from concepts that were not defined consistently across steps:

- Dependencies were labelled `explicit` in 3 of 4 complete runs; the gold has no `explicit` dependency.
- NFR R3 (p95 ≤ 2 seconds) became a responsibility of every component in 3 of 4 Claude runs.
- Responsibilities duplicated obligations; a single question to the Solution Architect bundled 3–4 sub-questions.
- "Responsibility" was defined only in step 3, while steps 4, 5 and 7 also use or create responsibilities. `too_broad` / `too_narrow` in step 5 had no definition.

Report 4.3 has grouping and splitting criteria (4.3.2, 4.3.5), says that step 5 checks "overly broad or narrow boundaries" and that step 7 performs split / merge, but gives no merge criteria and no definition of too broad / too narrow.

## Decision

One file, `src/contracts/glossary.ts`, text only, containing: a paragraph of pipeline context, definitions of the concepts, and the component boundary criteria. Each step inserts exactly the sections it uses into its system prompt and drops the older sentences that restated the same idea.

Criteria taken from the report:

- G1 (4.3.2): group operations that share a business capability, the same main data and the same business rules.
- G3 (4.3.2): sharing data alone is not enough to merge.
- T1 (4.3.2): split when capabilities differ, or when actors differ together with different data and no shared rule.
- T2 (4.3.2, already in the step 3 prompt): a rule shared by several groups becomes a separate component.
- T3 (4.3.5): differing quality needs that have a source are a reason to consider a split, in step 6; not mandatory.
- T4 (4.3.5): do not split because a list is long or out of preference.

Additional criteria, beyond the report, following cohesion / coupling principles:

- G2: a rule that requires operations to be immediately consistent with each other keeps them together.
- M1 (too narrow): one responsibility, serving exactly one other component, and not a shared rule → merge into that component.
- M2 (too narrow): two components that always go together, where every operation of one needs the other, and that hold the same rule → merge.
- B1 (too broad): serves several actors with unrelated capabilities and no shared data or rule → split.

Addendum 2026-11-19, after mama-crm run `2026-11-19T03-26-25-319Z` (14 → 10 components but still 30 dependencies; a "must follow the permission rules" edge from every configuration component, and the data-deletion component was a hub with 4 new edges):

- T2 narrowed: a shared rule becomes a separate component only when it has its own logic or data (for example, which data belongs to which owner / organisation). Clinic keeps its access-control component.
- T2a: a condition that only limits who may start an operation ("only admins can configure") goes with those operations; it does not become a component and creates no dependency.
- D1: an obligation that applies to the data of every component (deletion, time-based retention) is a responsibility of each data owner; one component may hold the shared policy (when, what) with the owners depending on it, instead of one component reaching into every other component.

## Consequences

- Prompts get longer. Each definition must be short; it defines a concept only, adds no domain-specific rules and no business facts.
- The criteria make decisions more consistent but do not force a single answer: for example, separating "view patient records" from "view clinic data" is correct under T1, and merging them as the gold does is also defensible.
- The effect must be measured: 3 Claude runs before and 3 after, with the same evaluation script. If the numbers are not better, remove the parts that do not help.
- G2, M1, M2 and B1 are additions of the implementation relative to the report; record them in Chapter 5 as a design decision of the implementation.
