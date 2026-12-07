# Handoff: style selection (stage 4.6), December 2026

Who this is for: whoever continues the research on stage 4.6 (architecture style selection) of DACN_new.
## Team integration

This submission brings the stage 4.6 engine, data, evaluations and manuscript to
`XuanSang2005/DACN_new:main`. The integration starts from team revision `67f2458` and includes
approved research revision `9e09dc1`. The fork review and its CI provide the provenance for the research.
[Fork PR #7](https://github.com/Hyriki/DACN_new/pull/7) · [Fork CI](https://github.com/Hyriki/DACN_new/actions/runs/47830949376)

| For the maintainer | Entry point |
|---|---|
| Contract and algorithm | [Quantum weights](../adr/0009-style-weights-from-quantum-handoff.md), [compatibility](../adr/0010-style-compatibility-v4.md) and [combination search](../adr/0011-style-combinations-per-level.md). Stage 4.5 supplies the quantum membership and qualities. Generated profiles assign equal weights within a quantum pending reviewed numeric weights. |
| Numerical claims | [Evaluation](../style-selection-formulas.md) and the [report chapter](../report/style-selection-evaluation.pdf) with its [LaTeX source](../report/style-selection-evaluation.tex). |
| Blind review | [Panel protocol and replay](p1-llm-panel/PROTOCOL.md), [LLM disagreements](p1-llm-panel/disagreements.csv), [pilot register](../../knowledge/style-selection/05_validation/d3_pilot/README.md), [blind D3 form](d3-pilot-blind.csv) and [reviewer instructions](d3-pilot-guide.md). Give human reviewers the blind material before sharing prefills. |
| User interface | The result panel uses the team's scrolling table and flag descriptions. L1 displays the weighted quality score and its evidence mass. [Desktop](../images/stage-4-6-desktop.png) · [Phone](../images/stage-4-6-phone.png) |

On the team checkout, run `pnpm typecheck`, `pnpm test`, and `pnpm exec vite build web` for the application.
Run `pnpm compat:build --check` and `pnpm eval:style` for table regeneration and legacy parity. Run
`pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --multistyle` for the conditional L2 comparison.
The local integration run passed 1,465 Vitest tests in 85 files, with 16 skipped. The four-quantum CLI
worked example led with event-driven at 0.557. Human D3 verification, independent C/A adjudication,
per-quantum weights and the v4 Python oracle are tracked below with their required inputs.

## Research closeout for the Hyriki PR

The local submission branch is `feat/style-selection-research-hyriki`, based on Hyriki main
`95a623f`. The earlier integration branch also includes team main `b1667f5`. This submission carries
the 4.6 changes only. Composite labels frozen at `349955e` correspond to `e12d110` in this history.
The forms retain their original input ID `64e56c5`. The eleven frozen files are checked
via the file manifest (ten data files plus one scorer), also verified against the equivalent `64cbe9f`.

| Handoff item | Session result and outstanding evidence |
|---|---|
| 1, human coding and D3 | Recovered the actual 17 IDs and screening log. The earlier judges covered PC01–PC19. Give two humans the blind pilot form and record source decisions for PC-P01–PC-P17. Report their agreement separately. [Pilot and review procedure](../../knowledge/style-selection/05_validation/d3_pilot/README.md) |
| 2–5, source, scope and compatibility | Quotes and scoped mechanisms inspected, union holdout rerun, two-Codex comparisons replayed. Human review of LinkedIn, Snuba, Supabase, three C/A grades and child drivers is pending. Cross-provider replication needs the two specified models. The 1997 Gacek report and a later author bibliography support method context and thesis identification. Full 1998 dissertation access remains open. |
| 6–7, parity and approval UI | v3 fixture rerun. The original engine files were absent from the supplied workspace archives. A v4 oracle run needs that versioned engine. Approval of individual combination plans remains a separate UI change once scoring is settled. |
| 8, source reliability | Ran leave-one-system-out selection of 15 source-strength settings. Held-out exact L1 hit@3 and fixed defaults both scored 6/16. Source confidence coverage and pilot grading provenance are recorded in the evaluation. Independent row grading and numeric weights from 4.5 remain open. |
| 9, manuscript | The approved [manuscript source](../report/style-selection-evaluation.tex) and its PDF are included in the team submission. |

Read in this order: this file, `docs/style-selection-formulas.md` (§0 for the one-minute picture, §12 combinations,
§13–15 Beta m and source reliability), ADRs 0009–0011, then `src/steps/12-style/`.

## 1. The seven requirements (author, 06/12/2026) and their status

| # | Requirement | Status | Where |
|---|---|---|---|
| 1 | Characteristic weights per quantum come from the 4.5 hand-off; no S0 | **Done.** `weight` is required per characteristic; system weights are the mean over quanta; a must-have of any quantum is a must-have of the system. Stage 4.5 has no step 7 yet, so `style-profile.ts` sends **equal weights 1/\|S_q\|** as a placeholder (author's choice). | ADR 0009, formulas §1, PR #3 |
| 2 | Drop structural fit (already used by 4.5) | **Done.** U_L1 = U_char; E7–E9 and `structural_fit_directions.csv` removed. Edges/stores still raise structure flags. | ADR 0009, PR #3 |
| 3 | Explain m in the Beta formula; why m = 2 | **Done (argument + sweep).** m is the BRS normalisation weight / an equivalent sample size; only ratios matter; m_book = 2 equals the uniform prior's strength. Sweep rerun after #3: the top style never moves; full orders hold for m_book ≥ 2, α ≤ 1, but not for m_book ≤ 1 or α = 2 (space_based and microservices are 0.001 apart). | formulas §13, `pnpm tsx eval/style-m-sweep.ts`, PR #2 |
| 4 | Papers on judging reliability of the S2 dataset sources | **Done (literature + proposed grading).** Admiralty code, GRADE, Garousi et al. grey-literature quality, Rainer & Williams blog credibility, Dawid–Skene / truth discovery for later. Not yet applied to every row. | formulas §14–15, PR #2 |
| 5 | Rebuild the compatibility table (Abd-Allah's rules) with a clear method, and validate it | **Rebuilt (v4), partly validated.** Two relations: C(U,L) across levels (directed) and A(s,t) within a level (symmetric); grades 1/0.7/0.45/0.1; built by script, a test fails if the committed table drifts. Checked against 17 pairs from 16 public systems: 0 observed pairs excluded. Second coder and expert kappa still missing. | ADR 0010, `knowledge/style-selection/04_compatibility/`, PR #4 |
| 6 | Combinations of 2–3 styles per level, loop from distributed to atomic, lower levels compatible with upper | **Done, next to the old bundles.** `combine.ts`; `combinations` field in `output.json`; review cards/decision/UI not yet per plan. | ADR 0011, formulas §12, PR #1 |
| 7 | Papers to derive the Fit score within and across levels | **Searched; no source validates the formula as a whole.** max-over-members is a design choice that the sources read argue against; min-over-pairs is partly supported (weakest link). Replaced max by OWA with orness α and validated on 16 systems (below). | formulas §12 table, PR #1 |

Extra work the author asked for along the way: 16 practice cases from service/infra products (PC20–PC35, PR #5).

## 2. Where things live

**Code** (`src/steps/12-style/`, no LLM): `knowledge.ts` (reads the CSVs), `evidence.ts` (Beta pooling), `rank.ts`
(S1 gate, S2 book filter, L1, L2, bundles), `combine.ts` (combination plans per level; `CombinationScorer` holds the
formula), `step.ts`, `rules.ts`, `contract.ts`. Profile from a run: `src/pipeline/style-profile.ts`
(`pnpm style --run <case>/<run id>`). The UI preview reviews bundles. Combination plans are available in CLI output and `output.json`.

**Data** (`knowledge/style-selection/`):
- `01_book/`, `02_model_A/`: Richards & Ford star ratings and Model A rows.
- `03_practices/practice_cases.csv` (PC01–PC35), `practice_case_quotes.csv` (a quote per rating for PC20–PC35, with a
  `validation_overlap` column), `practice_guidelines.csv`.
- `04_compatibility/`: **inputs** `style_features.csv`, `table8.csv`, `bridging_connectors.csv`,
  `mismatch_decisions.csv`, `co_use_evidence.csv`; **built outputs** `style_compatibility.csv` (C) and
  `style_pair_affinity.csv` (A), never hand-edited; `compatibility_v3_vs_v4.csv` (diff); `observed_combinations.csv`
  and `observed_systems.csv` (16 coded public systems, with source URLs).
- `05_validation/observed_drivers.csv`: quality drivers of the 16 systems, with a quote each.
- `05_validation/observed_l2_scope.csv`: parent, child unit, scored and unscored qualities, evidence and
  source URLs for the seven L2 observations. Blank child drivers request the explicit system-driver proxy.
- `parity/` (Python engine oracle, `style_compatibility_v3.csv`) and `worked-example/` (gold of report §5).
- `parameters.csv` (values) and `expert_parameters.csv` (who sets each parameter, basis, how to calibrate).
  E22 identifies bridging connectors. E24 identifies combination parameters.

**Docs**: `docs/style-selection-formulas.md`; ADR 0011 (combinations), 0009 (weights from 4.5, no SF), 0010
(compatibility v4). Project-level files the author keeps outside the repo: `style-compatibility/` in the project
files (CSVs and the Kurniawan 2026 PDF); Abd-Allah's thesis PDF is on the author's machine (`style_selection/final/papers`).

**Commands** (all offline, no database):

| Command | What it does |
|---|---|
| `pnpm style <profile.json>` / `--run <case>/<id>` | Run stage 4.6 |
| `pnpm compat:build` | Rebuild C and A from the inputs in `04_compatibility/` |
| `pnpm compat:observed` | Grade each observed pair of real systems with C/A |
| `pnpm eval:combo [knowledge dir]` | Sensitivity of combination plans to α, ρ, π |
| `pnpm eval:combo-validate knowledge/style-selection` | Exact hit@k for 16 systems, plus per-candidate L2 scores and driver differences for all seven labelled children |
| `pnpm tsx eval/combo-case-review.ts` | Rerank after changing one C/A cell at a time and rerun the NYT query under its documented nested parent |
| `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection` | Compare the original seven labels using baseline, reviewed parent only, child drivers only and both |
| `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --structure` | Compare two L2 structure experiments with the reviewed 2/7 control, and trace Snuba and Monzo scores |
| `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --member-evidence` | Require local evidence for each member of a composite, compare with singletons only, and report exact and containment hit@3 |
| `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --multistyle` | Run those three policies on the historical seven, three frozen composite labels, and pooled ten |
| `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --keystone-ablation` | Cross direct/projected Keystone child weights with default/zero L2 size cost on all ten; trace the pair score and deterministic ties |
| `pnpm tsx eval/style-m-sweep.ts` | Sensitivity to m_book, α, non-book m on the worked example |
| `pnpm eval:style` | Parity of the TS port with the Python engine (60 profiles) |
| `pnpm vitest run src/steps/12-style eval` | Tests of this stage (161 pass; 7 PlantUML render tests in `8-render` fail in environments without the jar, unrelated) |

## 3. Decisions taken (and by whom)

- **Weights**: from the 4.5 hand-off; equal-weight placeholder until 4.5 step 7 exists (author, 06/12). System
  weights = mean of quanta, each quantum counting the same (proposed by the S0 thread; author asked to review it, not
  yet confirmed explicitly).
- **Distribution of event_driven and pipeline**: Richards & Ford (event-driven distributed, pipeline single node),
  not Abd-Allah Table 6 (author, 06/12).
- **Reading of real systems**: Uber/Airbnb "layers of services" = a layering rule, not the layered style; distributed
  pipelines (Keystone, Snuba) = event-driven with a pipeline nested per stage (author, 06/12).
- **α = 1 kept** to give maximum credit to complementary members. A mix can already beat its best member for α > 0.5; formulas §12 gives a counterexample at α = 0.75. The observed sample does not settle α.
- **Combinations run next to the single-style bundles** (ADR 0011 option B); the bundles, cards and decision are
  unchanged.
- **Parity and worked example stay on the v3 table and PC01–PC19** (`ENGINE_CASE_IDS`) until the Python engine is
  rerun; they check the arithmetic, not the data.
- **LLM compatibility review.** Two same-configuration Codex judges have scored the 108 C/A cells. The proposed cross-model replication remains open. [Results](p1-llm-panel/REPORT.md#each-judge-against-the-v4-rules)

## 4. Validation results so far

- **Combination plans vs 16 documented systems** (`pnpm eval:combo-validate knowledge/style-selection`, rerun on
  merged `main` 07/12): level-1 hit@3 **0.25–0.56** across α ∈ {1, 0.75, 0.5}, ρ ∈ {0, 0.02, 0.05}, against
  ~0.08 by chance; default (α 1, ρ 0.02) 0.375. Same range with every practice case dropped. Practice cases about the
  observed systems (incl. PC20–PC27) are dropped before scoring. Settings differ by 1–4 systems, so α and ρ stay
  design choices. Misses: Prime Video, Supabase, NiFi, Airflow (drivers include scalability, coded as single-node).
- **Compatibility vs real pairs** (`pnpm compat:observed`): 17 pairs, 0 graded should_not. Two graded risky:
  A(microservices, orchestration_soa) = 0.45 (Prime Video) and C(service_based, event_driven) = 0.45 (Supabase, D1).
- **Conditional L2 at defaults.** Monzo ranks 2nd. The six misses are LinkedIn (4), NYT (6), Uber DOMA (7),
  Netflix Keystone (12), Sentry Snuba (15) and Supabase (17). Each observed child passes the gate. Three
  cases have the observed style as a member of a top-three set (Monzo, LinkedIn and Supabase), and only
  Monzo matches the entire set. The [evaluation](../style-selection-formulas.md#conditional-l2-error-analysis)
  gives the candidate order, cutoff margin, driver contributions and source interpretation for each system.
- **L2 parent and driver review.** All seven systems have a reviewed parent and six have scorable child
  drivers. The paired comparison gives **1/7 baseline, 2/7 parent only, 1/7 drivers only and 2/7 with both**.
  NYT and Supabase are the two reviewed hits. NYT retains the system-driver proxy. Monzo loses its baseline
  hit. On the six cases with child drivers both runs score 1/6. The four historical ED → pipeline labels
  cover four distributed dataflows. NYT and Snuba also document steps inside a named processing unit.
  LinkedIn and the surveyed Keystone version leave more of the inner decomposition implicit. Keystone's
  fifth-ranked pipeline ties the leaders on inherited fault tolerance. Snuba remains fifteenth despite
  explicit evidence of an ingestion pipeline. C(ED, pipeline) is 1 in both cases.
  [Comparison and source-by-source assessment](../style-selection-formulas.md#l2-parent-and-driver-review)
- **L2 structure experiment.** On the same seven cases the evidence pool with a local workflow and the
  direct 0.10 chain bonus both give **2/7** exact conditional hits (NYT and Supabase). Snuba stays 15th
  with the contextual pool and rises to ninth with the bonus. At 0.20, every top-three set contains
  pipeline but the exact singleton ranks fourth. Three admissible supersets earn the same bonus and
  already outscore it. Monzo stays 21st throughout. Its earlier 2 → 21 shift came from replacing four
  system drivers with the service's maintainability driver, including the loss of two inherited scores.
  These experiments run only in evaluation. The signal uses post-deployment documentation. Before changing
  the production scorer, independently code locally observable transformations and evidence for *additional*
  proposed styles, then evaluate exact-set and member retrieval separately on fresh cases.
  [Rank table, method and score traces](../style-selection-formulas.md#snuba-and-the-l2-structure-experiment)
- **L2 evidence for each added style.** The reviewed control gives 2/7 exact and 2/7 containment.
  With the member gate alone both reach 3/7 (Uber, NYT, Supabase). With the previous 0.10 chain bonus,
  exact stays 3/7 and containment reaches 4/7. Snuba supplies the difference. Its Python consumer has
  a named, configured processor contract as well as a transformation chain. The supported
  `microkernel + pipeline` pair is third and the original singleton fourth. At +0.20 they rank first
  and second (both metrics 4/7). Singletons remain eligible throughout the gate. Six cases lose all
  composites. The singletons-only control also gives 3/7 exact without a bonus. Keep the retrospective
  comparison separate from production tuning. Ask a second coder to adjudicate Snuba's set and collect
  independently labelled composite cases before interpreting exact-hit gains as validation of peer composition.
  [Rules and results](../style-selection-formulas.md#evidence-for-each-additional-l2-style) ·
  [Mechanisms and sources](../../knowledge/style-selection/05_validation/l2_member_evidence.csv)
- **New composite targets.** Commit `349955e` freezes labels and settings before ranking. Astronomy Shop
  and kube-scheduler have microkernel + pipeline inside one process. The OpenStack Identity user path has
  layered + microkernel. At zero bonus, baseline, member filter and singletons only all give 0/3 exact
  and 0/3 full-set containment on the new cases. The filter admits all three pairs and ranks them
  4th, 4th and 5th. At +0.10, baseline gives 1/3 for both metrics, the filter gives 2/3 for both, and
  singletons only gives 0/3 for both. The same filtered run on all ten gives 5/10 exact and 6/10
  containment. At +0.20 the unfiltered baseline also retrieves both pipeline pairs on the new set.
  Preserve the zero-bonus primary comparison. The existing seven-case command and exact labels remain
  available. The next research check is independent adjudication, especially dependency direction on
  the OpenStack path, plus examples beyond the two pair types. [Evaluation and rank tables](../style-selection-formulas.md#frozen-evaluation-on-three-new-composite-l2-labels)
  · [Frozen protocol and scope](../../knowledge/style-selection/05_validation/multistyle_l2_protocol.md)
- **m sweep**: see §1 row 3 and formulas §13.3.
- **Limits of the frozen benchmark.** The original labels came from project AI sessions, with one coder per
  dataset and 16 systems selected for publicly available documentation. The subsequent P1 round provides
  two additional LLM readings of curated sources. Independent human review remains open.

## 5. Open items (suggested order)

### Session status after the seven-case and three-cell reviews

| Status | Handoff item and disposition |
|---|---|
| Completed in the branch | Sources, parent scope and child drivers for all seven historical L2 labels; per-member evidence, including the Snuba processor contract; three additional composite targets frozen at `349955e`; PC20–PC35 quote audit (item 2). |
| Reviewed, awaiting independent evidence | Item 3 retains C(service-based, event-driven) = 0.45, A(microservices, orchestration SOA) = 0.45 and A(layered, modular monolith) = 1.00 with the documented limitations. The OpenStack case below tests a **different** peer pair, A(layered, microkernel) = 1.00. |
| Completed this session | On ten fixed cases, isolate the OpenStack driver and L2 size cost, verify S3 mass, ties, cohort metrics, leakage holdout and the frozen-reference output. All eight direct flexibility cells have zero mass. The pair shares the top score when size cost is zero but remains fifth after the fewer-members tie-break. The projection moves the unfiltered pair to ninth and the member filter ranks it fifth. Removing the size cost loses an unfiltered NYT exact hit. [Four-way comparison](../style-selection-formulas.md#openstack-keystone-flexibility-and-the-l2-size-cost) |
| P1 forms and LLM round completed | The extended forms cover all ten L2 scopes and four D3 fields on PC01–PC19. Replay reproduced the five supplied outputs. A/B matched on 152/196 P1 and 67/76 D3 fields. The evaluation also compares each D3 field with the frozen project record. [Evaluation](../style-selection-formulas.md#blind-p1-panel-and-d3-candidate-review) |
| Human adjudication open | Collect blind human sheets before showing the LLM returns. Prioritize LinkedIn, Snuba and Supabase unit boundaries, child drivers on the three composite cases, and release units, control ownership and partition axes for the disputed C/A grades. Use PC-P01–PC-P17 and verify source, year, scope and outcome before signing any case. |
| Other research and design backlog | The manuscript and retrospective source-strength calibration are complete. Remaining dependencies are the full Gacek dissertation, original Python engine, reviewed 4.5 weights, cross-model replication, per-plan approval UI and independent source grades. Retain the leakage holdout on reruns. |

### Original handoff items

1. **Second human coder + Cohen's kappa** for `observed_systems.csv`, `observed_drivers.csv` and the C/A grades
   (needed for Chapter 5). Also human verification of the 17 pilot cases (D3).
2. **PR #5 quote audit completed** on 7 December: matched all 30 rating rows for PC20–PC35 to the primary documentation (including GitLab v16.4.7). Normalized punctuation and checked each part of composite quotations. Kong/Keycloak/Airflow support only extensibility (microkernel); GitLab gives goals only.
3. **Three compatibility grades reviewed on 7 December.** The [source review](#source-review-of-three-compatibility-cells)
   records the rule, observed scope and effect of changing each cell. The remaining work is to code release
   boundaries, control ownership and partition axes independently, and check the full Gacek (1998) thesis.
   The L2 scope records and paired rerun are complete. An independent coder should check the operator
   boundaries of the surveyed LinkedIn standardizer and Keystone router, and whether the NYT Denormalizer
   has a scorable requirement of its own. Record service version and driver evidence before viewing ranks.
4. **Leakage**: PC20–PC27 describe systems in `observed_systems.csv`; always drop them when validating (the scripts
   do). Mimir and Loki are one vendor family, not independent evidence.
5. **LLM review completed with two Codex judges.** The panel provides weighted κ against the v4 grades for
   each judge and an adjudication queue. The originally proposed Kimi K3 / Qwen replication remains open.
6. **Python engine and parity still on v3** and PC01–PC19: rerun `parity_oracle.py` on v4 and all cases, then
   regenerate the worked-example gold.
7. **Review UI and decision per combination plan**; then retire the single-style bundles once the formula and table
   are settled (ADR 0011 consequences). Greedy choice below level 1 may need a beam.
8. **Source reliability grades** (formulas §14) are proposed, not yet applied to every source row; calibration of m
   on labelled cases (Hit@3, leave-one-out) once a labelled set exists.
9. **Report**: use the revised chapter text and current validation tables in `docs/style-selection-formulas.md` §§0–1 and 12–14 for the next manuscript revision. The shared report PDF predates this update.

### Independent coding protocol

The [extended blind forms](p1-llm-panel/forms/) add parent, boundary, child styles and child drivers for
seven historical cases and three composite cases to the 156 original questions. Each returned P1 form
has 196 labels. Use `eval/style-panel.py` to score these forms and the separate 76-field D3 form.
The legacy commands below serve the original 156-question form. The LLM records, judge methods, exact
counts and κ by task are in the [panel report](p1-llm-panel/REPORT.md).

```sh
python -m unittest discover -s eval -p "test_style*.py" -v
python docs/handoff/p1-llm-panel/replay.py
```

For adjudication, read the [44 P1 and nine D3 differences](p1-llm-panel/disagreements.csv) and the
[three-way D3 table](p1-llm-panel/d3-project-comparison.csv). Review the 21 shared departures there
as well when auditing the historical nineteen. For D3 use the [separate blind sheet](d3-pilot-blind.csv)
and [reviewer guide](d3-pilot-guide.md). Both human returns must cover PC-P01–PC-P17.
Score them with `python eval/style-panel.py pilot-score human-a.csv human-b.csv`.
Record each source locator, decision, adjudicator and date in the coordinator’s decision sheet.

Freeze the repository commit for both coders. Generate the blind sheet and give the reviewer the sheet, the source
pages, the style vocabulary and grade definitions. Keep existing labels, rule outputs and the first coder's notes
hidden until the reviewer returns the completed sheet. The existing coding was produced in project AI sessions.
For a human–human agreement claim, collect two independent human sheets and compare those two codings separately.

```sh
python eval/style-agreement.py prepare review.csv
python eval/style-agreement.py score review.csv
python eval/style-agreement.py score reviewer-b.csv --reference reviewer-a.csv
python -m unittest discover -s eval -p test_style_agreement.py
```

For L1 and L2 use the style identifiers in `style_features.csv`, joined with `+`. Record `none` if the
source offers no evidence at that level. For drivers use semicolon-separated quality identifiers from the project's
characteristic vocabulary and record the supporting passage or section in `evidence`. Distinguish a layering
rule between services from a nested deployment style. Record which interpretation the source supports.

For C, grade the right style inside one unit of the left. Use `n/a` where nesting does not apply. For A, grade
two styles in the same scope. The ordered grades are `should_not`, `risky`, `extra_effort`, `fits_naturally`.
Document the connector or feature behind each judgement. Identity pairs are mechanical and excluded.

The sheet has 48 system-level judgements, 72 directed C cells and 36 unordered A cells. The scorer joins by
task and item, rejects missing entries, and lists disagreements for adjudication. It reports nominal κ on each
whole label set (order ignored), nominal κ on C applicability, and linearly weighted κ for A and for jointly
applicable C grades. A null κ means the statistic is undefined. Report the denominator and raw agreement
alongside κ. The 17 D3 pilot cases need their own human source verification.

### Integration and report notes, 7 December

The earlier integration rehearsal used Hyriki main `95a623f` and team main `b1667f5`. Upstream ADR 0008 adds a
system-level ordinal characteristic ranking. A reviewed numeric weight for each quantum still has to come from
4.5. Stage 4.6 currently uses equal within-quantum weights for generated profiles. Explicit profile weights
flow through to the system mean. Section 12 of the [formula reference](../style-selection-formulas.md#12-style-combinations-per-level-adr-0011)
contains the report table for the current dataset and the OWA bound.

The Python parity fixture agrees on 60/60 profiles and 654/654 quantum choices at the legacy v3/PC01–PC19
settings. The independent Python implementation lives outside the repository according to
[`parity_oracle.py`](../../knowledge/style-selection/parity/parity_oracle.py). Obtain the original
`style_selection/engine` directory and its version before replacing gold with v4/PC01–PC35 outputs.
The live v4 checks above can be run independently of this fixture.

### Source review of three compatibility cells

Abd-Allah's Table 6 describes features of four classic styles. Table 8 relates connectors to feature
assumptions that need checking. The project encoded these checks and added D1 (distribution) and G1
(control ownership). It chose the numeric grades and escalation rule. The 17 documented observations
give examples of co-use. There is no labelled negative set to estimate how often exclusion is correct.
[Abd-Allah, Tables 6 and 8](https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures) ·
[Rule builder](../../eval/compat-build.ts) · [Grade decisions](../../knowledge/style-selection/04_compatibility/mismatch_decisions.csv)

Gacek's 1997 research report describes extending the original vocabulary of styles. Later work distinguishes
distribution, encapsulation and layering as separate features. These sources support checking those features
separately. The full 1998 dissertation still needs review for additional rule coverage.
[Gacek, 1997 report](https://citeseerx.ist.psu.edu/document?doi=ed8d5a7761403cf485d7b319111e959377e1c8b5&repid=rep1&type=pdf) ·
[Gacek dissertation bibliographic reference, entry 26](https://www.cs.kent.ac.uk/people/staff/rdl/ADSFuture/gacek.pdf#page=14) ·
[de Lemos, Gacek & Romanovsky, §2.1](https://openaccess.city.ac.uk/id/eprint/251/)

**C(service_based, event_driven) = 0.45, Supabase.** The candidate unit is Realtime, a service alongside
Auth, Storage and the API with shared Postgres. Its change stream reads the Postgres replication log and
broadcasts to subscribers. The implementation supports a single node and a cluster running the same
Phoenix application. D1 fires when both style features say `multiple_nodes`. It cannot distinguish
replicas of one service from independently deployed child services. D1 is the only penalizing check
for this cell. **Retain 0.45 as the general v4 grade.** The documented replica case warrants a scoped
review. Before adding an exception, record which child components can be released independently and
which simply replicate Realtime. The sources establish a topology and leave its numeric grade open.
[Platform architecture](https://supabase.com/docs/guides/getting-started/architecture) ·
[Realtime data flow](https://supabase.com/docs/guides/realtime/architecture) ·
[Realtime implementation](https://github.com/supabase/realtime/blob/main/ARCHITECTURE.md)

**A(microservices, orchestration_soa) = 0.45, Prime Video.** The observed system is the pre-2023
video-quality monitoring subsystem. Its engineer describes distributed components coordinated by Step
Functions, transition charges and limits, and the cost of passing video frames through S3. The redesign
put these components in one process. The original account supports centralized workflow control at that
scope. The mapping to the catalogue's orchestration SOA remains a coding decision. G1 is risky when
only one style assumes a central coordinator. Connector check #11 in the SOA-to-microservices direction
adds `extra_effort`; the S3 transfer itself does not establish a shared enterprise database. Only G1
reaches the risky grade, and escalation requires two independent risky families. **Retain 0.45.**
A change to 0.10 would exclude an observed architecture. Reviewers should record who controlled this
workflow and whether participating services owned other workflows independently.
[Marcin Kolny, original engineering article, archived copy pp. 1–3](https://www.wudsn.com/productions/www/site/news/2023/2023-05-08-microservices-01.pdf) ·
[Generated peer grades](../../knowledge/style-selection/04_compatibility/style_pair_affinity.csv)

**A(layered, modular_monolith) = 1.00.** The peer checker finds no connector or control conflict.
It does not test the primary partition axis. Simon Brown distinguishes top-level packages organized by
technical layer from packages organized by component. Spring Modulith describes functional modules
with published APIs and internal implementations. A domain module can organize its internals in layers.
That example establishes two different scopes. None of the 17 observations codes this pair as two
styles at the same scope. **Retain 1.00 as the rule output with this evidence gap.** To justify a peer
grade, annotate the top-level module graph, the direction of dependencies and the scope at which each
constraint applies. Independent reviewers can then distinguish peer composition from layering inside modules.
[Simon Brown, Modular Monolith](https://simonbrown.je/modular-monolith/) ·
[Spring Modulith fundamentals](https://docs.spring.io/spring-modulith/reference/fundamentals.html) ·
[Observed pairs](../../knowledge/style-selection/04_compatibility/observed_combinations.csv)

Each row below reranks the same 16 systems after **one in-memory change** to v4. A changes in both
directions, C in the indicated direction only. The corpus, driver weights and ranking parameters are fixed.

| Change from v4 | Exact L1 hit@3 | Conditional L2 hit@3 | Effect on focal case |
|---|---:|---:|---|
| Baseline | 6/16 | 1/7 | Supabase L2 ranks 17, Prime Video L1 ranks 13 |
| Supabase C from 0.45 to 0.70 | 6/16 | 1/7 | Supabase L2 ranks 9, Final 0.54583 |
| Supabase C from 0.45 to 1.00 | 6/16 | 2/7 | Supabase L2 ranks 2, Final 0.58333 |
| Prime Video A from 0.45 to 0.10 | 6/16 | 1/7 | The observed Prime Video L1 set is excluded |
| Layered + modular monolith A from 1.00 to 0.70 | 6/16 | 1/7 | Other candidates move; NYT L2 ranks 5 and Supabase L2 ranks 14 |

The NYT parent-scope experiment changes the parent alone and leaves all cells at v4. It moves pipeline
from sixth to second. Both experiments use labels already inspected in this review. A higher hit count on
these seven cases provides no independent calibration. The next evaluation needs independent coding
of scope and a separate labelled sample for testing proposed changes.

## 6. References (with download links)

Links go to an open PDF where one was found, otherwise to the DOI/publisher page (may need university access).
How far each source was read is recorded in formulas §12 and §15.

Compatibility and composition
- A. Abd-Allah, *Composing Heterogeneous Software Architectures*, PhD thesis, USC, 1996.
  [academia.edu](https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures) (author's PDF is in `style_selection/final/papers`)
- C. Gacek, *Detecting Architectural Mismatches During Systems Composition*, PhD thesis, USC, 1998 (not read).
  [Newcastle eprints](https://eprints.ncl.ac.uk/159337)
- D. Garlan, R. Allen, J. Ockerbloom, "Architectural Mismatch, or Why it's hard to build systems out of existing
  parts", ICSE 1995. [PDF (CMU KiltHub)](https://kilthub.cmu.edu/articles/journal_contribution/Architectural_Mismatch_or_Why_it_s_hard_to_build_systems_out_of_existing_parts/6603626/1)
- D. Garlan, M. Shaw, "An Introduction to Software Architecture", CMU-CS-94-166, 1994.
  [academia.edu](https://www.academia.edu/8845091/An_Introduction_to_Software_Architecture)
- D. Yakimovich, J. Bieman, V. Basili, "Software architecture classification for estimating the cost of COTS
  integration", ICSE 1999. [PDF (UMD)](https://www.cs.umd.edu/users/basili/publications/proceedings/P83.pdf)
- M. Richards, N. Ford, *Fundamentals of Software Architecture*, O'Reilly, 1st ed. 2020, 2nd ed. 2025 (book).
  [O'Reilly](https://www.oreilly.com/library/view/fundamentals-of-software/9781098175504/)
- R. Kurniawan et al., hybrid monolith–microservices on Odoo, JIM-ID, 2026 (one lab case; assessed as not a rule
  source). Copy in project files: `style-compatibility/papers/Kurniawan-2026-hybrid-monolith-microservices-Odoo.pdf`.

Combination formula (item 7)
- S. Farshidi, S. Jansen, J. M. van der Werf, "Capturing software architecture knowledge for pattern-driven
  design", JSS, 2020. [arXiv PDF](https://arxiv.org/pdf/2005.08393)
- N. Harrison, P. Avgeriou, "Leveraging architecture patterns to satisfy quality attributes", ECSA 2007.
  [Springer](https://link.springer.com/doi/10.1007/978-3-540-75132-8_21)
- N. Harrison, P. Avgeriou, "Analysis of architecture pattern usage in legacy system architecture documentation",
  WICSA 2008. [PDF (CORE)](https://core.ac.uk/download/519194966.pdf) · [record](https://research.rug.nl/en/publications/60639e30-b542-41bc-b86b-0dba0175125d)
- I. Crnkovic, M. Larsson et al., "Classification of quality attributes for predictability in component-based
  systems", DSN WADS 2004. [PDF](https://www.cs.kent.ac.uk/events/conf/2004/wads/DSN-WADS2004/Papers/crnkovic.pdf)
- G. Canfora, M. Di Penta, R. Esposito, M. L. Villani, "An approach for QoS-aware service composition based on
  genetic algorithms", GECCO 2005. [DOI](https://doi.org/10.1145/1068009.1068189)
- T. Schiex, "Possibilistic constraint satisfaction problems, or how to handle soft constraints?".
  [arXiv PDF](https://arxiv.org/pdf/1303.5427)
- D. Dubois, H. Fargier, H. Prade, "Possibility theory in constraint satisfaction problems", Applied Intelligence
  6, 1996 (not opened). [Springer](https://link.springer.com/doi/10.1007/BF00132735)
- R. R. Yager, "On ordered weighted averaging aggregation operators in multicriteria decision making", IEEE SMC
  18(1), 1988. [DOI](https://doi.org/10.1109/21.87068)

Beta m and source reliability (items 3–4)
- A. Jøsang, R. Ismail, "The Beta Reputation System", Bled eConference 2002.
  [PDF](https://mn.uio.no/ifi/english/people/aca/josang/publications/ji2002-bled.pdf)
- A. Jøsang, *Subjective Logic*, Springer, 2016. [DOI](https://doi.org/10.1007/978-3-319-42337-1)
- S. Morita, P. F. Thall, P. Müller, "Determining the effective sample size of a parametric prior", Biometrics
  64(2), 2008. [PDF](https://odin.mdacc.tmc.edu/%7Epfthall/main/Biometrics_ESS_2008.pdf)
- J. G. Ibrahim, M.-H. Chen, "Power prior distributions for regression models", Statistical Science 15(1), 2000.
  [DOI](https://doi.org/10.1214/ss/1009212673)
- J. G. Ibrahim, M.-H. Chen, Y. Gwon, F. Chen, "The power prior: theory and applications", Statistics in Medicine,
  2015. [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC4626399/)
- B. Kitchenham, T. Dybå, M. Jørgensen, "Evidence-based software engineering", ICSE 2004.
  [DOI](https://doi.org/10.1109/ICSE.2004.1317449)
- G. H. Guyatt et al., "GRADE: an emerging consensus on rating quality of evidence and strength of
  recommendations", BMJ 336, 2008. [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC2335261/)
- M. Ivarsson, T. Gorschek, "A method for evaluating rigor and industrial relevance of technology evaluations",
  EMSE 16(3), 2011. [DOI](https://doi.org/10.1007/s10664-010-9146-4)
- V. Garousi, M. Felderer, M. V. Mäntylä, "Guidelines for including grey literature and conducting multivocal
  literature reviews in software engineering", IST, 2019. [arXiv PDF](https://arxiv.org/pdf/1707.02553)
- A. Williams, A. Rainer, "How do empirical software engineering researchers assess the credibility of
  practitioner-generated blog posts?", EASE 2019. [DOI](https://doi.org/10.1145/3319008.3319013)
- A. Rainer, A. Williams, "Practitioner-generated blog posts as evidence for software engineering research".
  [arXiv PDF](https://arxiv.org/pdf/2103.01845)
- Admiralty code (source reliability / information credibility). [Wikipedia](https://en.wikipedia.org/wiki/Admiralty_code)
- A. P. Dawid, A. M. Skene, "Maximum likelihood estimation of observer error-rates using the EM algorithm",
  JRSS C 28(1), 1979. [DOI](https://doi.org/10.2307/2346806)
- Y. Li et al., "A survey on truth discovery", SIGKDD Explorations, 2016. [arXiv PDF](https://arxiv.org/pdf/1505.02463)

Removed parts (for the report's history)
- F. H. Barron, B. E. Barrett, "Decision quality using ranked attribute weights", Management Science 42(11), 1996
  (ROC weights of the removed S0). [DOI](https://doi.org/10.1287/mnsc.42.11.1510)

Agreement statistics for open item 1
- J. Cohen, "A coefficient of agreement for nominal scales", 1960. [DOI](https://doi.org/10.1177/001316446002000104)
- J. Cohen, "Weighted kappa", Psychological Bulletin 70(4), 1968. [DOI](https://doi.org/10.1037/h0026256)
