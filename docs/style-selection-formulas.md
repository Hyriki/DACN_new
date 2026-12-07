# Architecture style selection: the formulas in plain words

This file explains each number that `pnpm style` prints: where it comes from, why it is computed that way, and how to
read it. The §5 example has four quanta (Catalog/Search, Order/Payment, Notification and Reporting/ETL).
The numerical gold and §13 sweep use the frozen v3 compatibility table and PC01–PC19. The CLI uses the live v4
table and PC01–PC35, so some values differ. Run the live example with:

```bash
pnpm style knowledge/style-selection/worked-example/quanta.json
```

The code is in `src/steps/12-style/`. The parameters (numbers such as 0.2, 0.125, 0.5) are in
`knowledge/style-selection/parameters.csv` (one value per row, read by the code), each with a code E1, E2, …;
`expert_parameters.csv` next to it describes them for people

---

## 0. The whole picture in one minute

Picture choosing **how to organise a company** with 4 departments.

- **L1 (system style)** is how the whole company is organised: do departments talk by email (event-driven), in
  meetings (service-based), or is each department an independent subsidiary (microservices)?
- **L2 (quantum style)** is how each department works *inside*: accounting runs as an assembly line (pipeline),
  customer care is split into layers (layered)…
- **Bundle** = one way to organise the company + how each department works. The stage returns the **3 best
  bundles**, ranked, and the architect picks one.

The order of the steps:

```text
    Weights per quantum from the 4.5 hand-off     → w_q,c; system weights = their mean
S1  Remove styles that cannot be used             → candidate list
S2  Coarse filter with the book's star table      → remaining candidates
S3  Score L1, keep the top 3                      → U_L1
L2  For each top-3 L1, pick a style per quantum   → Final
    Combine into a bundle                         → B
L2-V The architect reviews each L1 × L2 pair      → may change the result
     The architect decides                        → APPROVED / REJECTED
```

One thing to keep in mind from the start: **no step uses an LLM**. Every number comes from sourced data (the book,
papers, case studies), from the stage 4.5 hand-off and from what the architect declares.

Two parts of the style report v0.13 are **not** in the stage any more (decision of 2026-12-06): the S0 form that turned
H/M/L ratings into weights, because the 4.5 contract accepts per-quantum weights (the current adapter supplies equal weights); and the structural fit
SF in the L1 score, because stage 4.5 already grouped the components on the same edges, stores and must-links.

---

## 1. Weights: taken from the stage 4.5 hand-off

Stage 4.5 (report 4.5, steps 6–7 and Gate B) ends with, for each quantum q, the set S_q of its architectural
characteristics, a must-have flag on each, and reviewed weights w_q,c that sum to 1. Stage 4.6 uses them **as they
are**: it does not ask for H/M/L ratings and derives no weight of its own.

- A characteristic without a weight is a schema error: the hand-off is incomplete.
- Weights that do not sum to 1 are rescaled to sum 1, with the warning `STEP12-WEIGHTS-NOT-NORMALISED` (Gate B should
  have caught it).
- A quantum with no characteristic, or with none that any source rates, is marked `INSUFFICIENT_EVIDENCE` and gets no
  L2 suggestion. The stage does not guess for it.

**The system weights** (for S2 and L1) are not in the hand-off, so the stage derives them: the mean of the quanta's
weights, each quantum counting the same.

```text
w_c = (1/|Q|) · Σ_q w_q,c          (w_q,c = 0 when c is not in S_q)
```

The sum is again 1. A must-have of any quantum is a must-have of the system, since a must-have cannot be traded away
by a weighted score. In the worked example (4 quanta): simplicity (0.20 + 0.40)/4 = 0.15, fault_tolerance
(0.25 + 0.35)/4 = 0.15, overall_cost (0.25 + 0.35)/4 = 0.15, performance 0.1125, reliability 0.1125, elasticity 0.10,
scalability 0.0875, testability 0.075, evolutionary 0.0625.

**Placeholder until stage 4.5 has step 7.** The 4.5 stage in this repo does not derive reviewed weights yet. Until it
does, the hand-off builder (`src/pipeline/style-profile.ts`) gives each quantum's characteristics equal weights
1/|S_q| and says so in its notes. No weight is derived from priorities.

---

## 2. S1: removing styles that cannot be used

This step does not score anything; it only applies hard rules.

- **More than 1 quantum ⇒ the system must be distributed.** Only 4 L1 candidates remain: service_based, event_driven,
  space_based, microservices. Reason: per Richards & Ford, monolithic styles (layered, pipeline, microkernel…) always
  have exactly 1 quantum.
- **Exactly 1 quantum:** nothing is removed, and L2 = L1.
- **microservices is never an L2.** A quantum cannot itself be "a microservices system".
- **APPROVED deployment constraints:**
  - "single deployable" removes styles that need several deployment units (service_based, event_driven, space_based,
    orchestration_soa);
  - "multiple" does the opposite.

  A constraint still UNDER_REVIEW only warns; it removes nothing.
- **A gap with `blocking: true`** stops the stage with the result `INCOMPATIBLE`.

The output states the assumption `QUANTUM_IS_DEPLOYMENT_UNIT`: each quantum is deployed as its own unit.

---

## 3. S2: coarse filter with the book's star table

*Fundamentals of Software Architecture* (Richards & Ford 2020) rates each style from 1★ to 5★ on 11 criteria:
deployability, elasticity, evolutionary, fault tolerance, modularity, overall cost, performance, reliability,
scalability, simplicity, testability.

**Step 1: turn stars into a number from 0 to 1, with 3★ as neutral:**

```text
v = (stars − 1) / 4        1★ → 0,  3★ → 0.5,  5★ → 1
```

**Step 2: compute the fit according to the book:**

```text
F(style) = Σ weight × v
```

**Step 3: apply the filter rules:**
- **Veto:** a style with 1★ on a *must-have* characteristic is removed. Only 1★ vetoes, because stars are a coarse
  rating.
- **Keep** styles whose F is within 0.15 of the best style, and always keep at least 5 styles so that later steps
  still have a choice.
- **Advisory mode:** if the characteristics the book *does* rate carry less than 50% of the total weight (for example
  the architect mainly cares about security, which the book does not rate), S2 removes nothing except vetoes.

The architect's characteristic names are mapped to the book's rows through `char_map.csv`. For example availability =
half fault_tolerance + half reliability; maintainability is split over modularity, testability and evolutionary.

In the worked example only 4 candidates remain after S1, and the "keep at least 5" rule means S2 removes nothing.

S2 runs on the system weights of section 1.

---

## 4. S3: scoring L1 by pooling evidence (the most important part)

### 4.1 The idea: an average with "2 virtual votes"

For each (style, characteristic) pair there can be several sources of opinion:

| Source | What it says | Weight m |
|---|---|---|
| Book (star table) | v = (stars − 1)/4 | 2 |
| Model A (survey paper; rows copied from the book's own table are skipped, so the book counts once) | score −2..+2 mapped to 0..1 | 2 / 1 / 3 by confidence |
| Practice case (a real company changing style) | 1 if it improved, 0 if it got worse | at most 0.5, times confidence and similarity |
| Guideline (advice from practitioners) | 1 if for, 0 if against | 0.5 × confidence |

They are pooled with the **Beta Reputation System** (Jøsang & Ismail 2002), the same kind of formula rating sites
use:

```text
score = (Σ m·x + 1) / (Σ m + 2)
```

**In words:** add up all the votes (each with weight m and value x), then **add 1 virtual "good" vote and 1 virtual
"bad" vote** before taking the average.

Why the 2 virtual votes? Because if a single source says "excellent", we should not trust it 100%. The two virtual
votes pull the score towards 0.5 (neutral) while evidence is thin. The more evidence there is, the less they matter.

**Worked by hand:**

| Situation | Computation | score |
|---|---|---|
| No evidence at all | (0 + 1) / (0 + 2) | 0.5 |
| Book only, 5★ (x = 1, m = 2) | (2 + 1) / (2 + 2) | 0.75 |
| Book only, 4★ (x = 0.75) | (1.5 + 1) / 4 | 0.625 |
| Book only, 3★ | (1 + 1) / 4 | 0.5 |
| Book only, 1★ | (0 + 1) / 4 | 0.25 |

So **with the book alone every score lies between 0.25 and 0.75**, never 0 or 1. This is on purpose: the book is one
source, not the truth.

### 4.2 Combining characteristics: U_char

```text
U_char(style) = Σ weight × score
```

**Real example: event_driven in the worked example** (system weights of section 1)

| Characteristic | Weight | score | Sources | Contribution |
|---|---|---|---|---|
| fault_tolerance | 0.15 | 0.750 | book 5★ | 0.113 |
| performance | 0.1125 | 0.750 | book 5★ | 0.084 |
| overall_cost | 0.15 | 0.500 | book 3★ | 0.075 |
| scalability | 0.0875 | 0.754 | book 5★ + case PC12 | 0.066 |
| reliability | 0.1125 | 0.500 | book 3★ | 0.056 |
| elasticity | 0.10 | 0.500 | book 3★ | 0.050 |
| evolutionary | 0.0625 | 0.760 | book 5★ + cases PC12, PC16 | 0.047 |
| simplicity | 0.15 | 0.244 | book 1★ + case PC16 | 0.037 |
| testability | 0.075 | 0.375 | book 2★ | 0.028 |
| **U_char** | | | | **0.556** |

Compare **microservices**: the book rates its overall_cost and simplicity 1★, and case studies complain about both
(PC01: Amazon Prime Video moved back to a monolith and cut cost by over 90%…). Those two scores drop to about 0.25 and
0.23, which pulls the whole sum down to U_char = 0.515.

### 4.3 N: "how much evidence we are relying on"

```text
N(style) = Σ weight × (total weight m of the evidence)
```

With the book alone N is exactly 2. N < 2 means most of the weight falls on characteristics with almost no evidence.
The stage then raises `LOW_EVIDENCE`: "this score is mostly a guess, do not trust it too much".

Every U score is shown with its N.

---

## 5. The L1 score

```text
U_L1 = U_char
```

The style report v0.13 mixed in a structural fit, U_L1 = 0.8 × U_char + 0.2 × SF, where SF measured how well a style
suits the edges, stores and must-links between quanta. That term is removed: stage 4.5 already chose the quantum
boundaries from exactly that structure (SYNC edges cut, shared stores split, local transactions kept together), so
scoring it again in 4.6 would count the same evidence twice. The edges, stores and must-links still raise the
structure flags (`SYNC_UNDER_EDA`, `L2_STYLE_UNSUPPORTED_BY_STRUCTURE`, `EVENTUAL_ON_ATOMIC`); they no longer change a
score.

- Worked example: event_driven 0.556 > service_based 0.548 > microservices 0.515 > space_based 0.514.
  Top 3 = event_driven, service_based, microservices.

`TOSS_UP`: if ranks 3 and 4 are less than 0.01 apart, it is a coin toss. The architect should look at both. In the
worked example microservices and space_based are 0.001 apart, so both are flagged.

---

## 6. L2: choosing a style per quantum

For **each** L1 in the top 3, and for **each** quantum, every valid L2 style is scored.

### 6.1 Fit: does this style serve the quantum well?

Fit is like U_char but uses the **quantum's weights** from the hand-off, plus an **inheritance** rule:

> If the system style (L1) is distributed, it *already* gives each quantum separate deployment, separate scaling and
> fault isolation. So for the 5 characteristics scalability, elasticity, deployability, fault_tolerance and
> availability, the quantum takes the **higher score** of L1 and L2.

```text
Fit = Σ_{c not inherited} w·score(L2, c) + Σ_{c inherited} w·max(score(L1, c), score(L2, c))
```

**Example: Q2 Order/Payment under L1 = event_driven, trying L2 = service_based.** Q2's weights: reliability 0.45,
testability 0.30, fault_tolerance 0.25.

| c | w | service_based score | Inherited? | Used |
|---|---|---|---|---|
| reliability | 0.45 | 0.625 (4★) | no | 0.625 |
| testability | 0.30 | 0.625 (4★) | no | 0.625 |
| fault_tolerance | 0.25 | 0.625 (4★) | **yes**: event_driven 0.75 | **0.75** |

Fit = 0.45 × 0.625 + 0.30 × 0.625 + 0.25 × 0.75 = **0.656**

### 6.2 C and A: do two styles get along?

Two tables, built by `pnpm compat:build` (`eval/compat-build.ts`) from the inputs in
`knowledge/style-selection/04_compatibility/`. `pnpm compat:build --check` and `eval/compat-build.test.ts` fail when a
committed table differs from what its inputs give, so the tables are never edited by hand. ADR 0010 records why.

Garlan & Shaw (1994, s.3.8) name two ways to combine styles, and each table models one:

| Table | Meaning | Direction |
|---|---|---|
| `style_compatibility.csv`, **C(U, L)** | style L inside one unit (a quantum) of style U: *hierarchical* combination, across levels | directed |
| `style_pair_affinity.csv`, **A(s, t)** | styles s and t organise the same units: combination *at one level* | symmetric |

**Method.** Each style has the seven conceptual features of Abd-Allah (1996) s.6.3 Table 6
(`style_features.csv`) and a set of bridging connectors it uses to reach a unit (`bridging_connectors.csv`).
Abd-Allah's Table 8 (`table8.csv`) says which mismatches a connector can cause against which feature. For C(U, L) the
connectors of U are checked against the features of L; for A(s, t) the connectors of s against t *and* of t against s
(Abd-Allah's group operation joins peers, so both directions count). Two supplementary checks are not in Table 8: D1 (a
distributed style inside one deployable unit of another distributed style) and G1 (a style that brings its own
central orchestrator). Where a feature departs from Table 6 (event-driven, pipeline), `style_features.csv` says why
in its column `deviation_from_table6`.

Each check that fires has a **grade** (`mismatch_decisions.csv`, columns `cross_level` and `peer`, each with its
reason). The grades are the four answers of a review card, with the values of E19:

| Grade | Value | Meaning |
|---|---|---|
| fits_naturally | 1.0 | nothing to do, or a design note (for example the unit's endpoint takes the remote call) |
| extra_effort | 0.7 | works with a known mechanism (message translation, wrapping a shared database) |
| risky | 0.45 | possible but against the grain of one style |
| should_not | 0.1 | **removed** (below c_min = 0.4) |

```text
C (or A) = value of the worst grade among the checks that fire
           two or more distinct `risky` families give `should_not`
```

There is no numeric cost model of mismatches to borrow: Yakimovich, Bieman & Basili (1999) order integration effort
only as ordinal distances. So C and A are ordinal grades, and the four values are design choices (E19), the same
values a reviewer's answer gives. A monolithic upper style is the last level, so C(monolithic, other) is not defined
(rule R0, value 0).

Examples: orchestration_soa inside microservices has C = 0.1 (D1 and G1 are both risky), so it is removed.
Microservices and event-driven at one level have A = 1; Richards & Ford (2025, ch. 15) say event-driven
architecture can be "embedded within other architecture styles", with event-driven microservices as the example. Layered and event-driven at one level have A = 0.1 (#15: one needs one node, the other
several), so layered goes one level down instead.

`compatibility_v3_vs_v4.csv` lists every cell that changed against the v3 table:
18 judgement changes (5 more rows are new, and 10 cells moved only because the grade values replace the v3
penalties). The three corrections behind most of them: event-based has shared data variables in Table 6 (v3 left them out, so #11 fired wrongly); #9/#12 is a
boundary adapter like #15 (v3 charged 0.25 for one and 0 for the other); D1 now depends on distribution only (v3
used a flag that gave service_based × service_based 0.5 but event_driven × event_driven 1). The worked example in
section 6.3 and the parity fixture were computed on the v3 table and still use it (`parity/style_compatibility_v3.csv`).

### 6.3 Final: balancing "fits the quantum" and "fits the system"

```text
Final = Fit − 0.125 × (1 − C)
```

**In words:** a style fully compatible with the system (C = 1) loses nothing. The lower C, the more it loses, at most
0.125.

Q2 under event_driven: service_based has Fit 0.656 and C 0.75, so Final = 0.656 − 0.125 × 0.25 = **0.625**. This is
the highest score, so **Q2 picks service_based**. The runner-up is microkernel at 0.531.

**Where does 0.125 come from?** In the parameter file, π = 0.25 is written on the "star" scale used by the book. But
Beta scores (section 4) are squeezed by half: with the book alone they lie in 0.25–0.75 instead of 0–1. So the penalty
must be squeezed by half too, otherwise C would weigh twice as much as intended:

```text
λ = m_book / (m_book + 2) = 2 / 4 = 0.5
π_β = λ × π = 0.5 × 0.25 = 0.125
```

Every other "gap" threshold is multiplied by λ in the same way. For example the TOSS_UP threshold 0.02 becomes 0.01.

### 6.4 Quantum-level flags

| Flag | Raised when | Meaning |
|---|---|---|
| `L2_TOSS_UP` | the best style beats the runner-up by less than 0.01 | practically a tie; the architect should choose |
| `WEAK_COMPAT` | C < 0.7 | usable, but fitting it into the system will be hard |
| `LOW_FIT` | Fit < 0.5 | no style really suits this quantum |
| `L2_STYLE_UNSUPPORTED_BY_STRUCTURE` | event_driven chosen inside a quantum that has no internal async edge or shared store | the style needs structure the quantum does not have |
| `EVENTUAL_ON_ATOMIC` | an eventual-consistency style (event_driven, space_based) chosen for a quantum with mandatory transactions | data may briefly disagree, which the business does not allow |

---

## 7. Bundle: combining and ranking

```text
Q = mean Final of the style chosen for each quantum
B = 0.5 × U_L1 + 0.5 × Q
```

Half the score for "the whole system suits this style", half for "each department lives well inside it" (E14,
μ = 0.5).

**Example: the event_driven bundle.**
- Final per quantum: Q1 0.650, Q2 0.625, Q3 0.637, Q4 0.669, so Q = **0.645**.
- B = 0.5 × 0.556 + 0.5 × 0.645 = **0.601**.

| Rank | L1 | U_L1 | Q | **B** | Coherence | Distinct L2 styles |
|---|---|---|---|---|---|---|
| 1 | event_driven | 0.556 | 0.645 | **0.601** | 0.838 | 4 |
| 2 | microservices | 0.515 | 0.648 | **0.581** | 0.875 | 4 |
| 3 | service_based | 0.548 | 0.596 | **0.572** | 0.700 | 4 |

service_based is second by U_L1 but third by B: under it two quanta take a style with C = 0.5, so its Q is lowest.

- **Coherence:** the mean C of the chosen styles, i.e. how well the whole bundle fits together.
- **Distinct L2 styles:** the more there are, the more kinds of style the operations team must know, i.e. higher
  operating cost.
- **`SYNC_UNDER_EDA`:** L1 is event-driven but synchronous edges between quanta remain.

### Reading the numbers correctly

- **B = 0.60 does not mean "60% fit".** Beta scores are always pulled towards 0.5 when evidence is thin. What matters
  is the **ranking and the gaps** between bundles.
- Always read U together with N. A high score with a low N deserves caution.

---

## 8. L2-V: the architect reviews each pair without looking at numbers

Each (L1, quantum) pair has a **review card**. The architect answers in plain words, and the stage turns the answer
into C:

| Answer | C used |
|---|---|
| Fits naturally, everyone does it | 1.0 |
| Works, but takes effort | 0.7 |
| Risky, avoid if possible | 0.45 |
| Should not be done | 0.1 (removed) |

The card shows **how each answer would change the result**. For example on the card microservices × Q3 Notification,
where the stage proposes layered:
- Answering "fits naturally" keeps layered.
- Answering "takes effort" switches to microkernel. The two styles are only 0.001 apart, so this is a real tie.

**A card is required** when the answer could change the result, or when no source supports that style pair. In the
worked example all 12/12 cards are required, because only the pair microservices ⊃ layered has a source (Richardson
2018).

An answer has one of two scopes:
- **"This project only":** L2 is rerun with the new C right away.
- **"Propose a change to the shared table":** queued for the expert panel; the current result does not change.

Finally the architect picks a bundle (`HUMAN_APPROVED`) or rejects (`HUMAN_REJECTED`, preferably with a reason). Each
decision is appended; earlier decisions are never overwritten.

---

## 9. "Is this result robust?" indicators

| Indicator | What it measures | Worked example |
|---|---|---|
| `weightSensitivity` | Raise or lower each system weight by 10%: share of trials that keep the same top 3 | 0.722 |
| `bundleOrderStability` | Try 9 settings π ∈ {0.15, 0.25, 0.4}, μ ∈ {0.3, 0.5, 0.7}: share that keep the bundle order | 0.667 (μ = 0.7 swaps ranks 2 and 3) |
| `sourceAgreement` | Kendall τ: when each source (book / Model A / practice) is used alone, do the rankings agree? 1 is full agreement, −1 opposite, null not enough data to compare | book ~ practice = 1 |

If a small change to a parameter flips the ranking, the architect should weigh the choice themselves instead of
trusting the stage.

---

## 10. Who sets each number

| Code | Who | Value | Used in |
|---|---|---|---|
| A1, A2 | architect, in stage 4.5 | weights w_q,c and must-have flags (the hand-off) | S2, S3, L2 |
| A7 | architect | answers on review cards | L2-V |
| E1 | expert | source weight: book 2, Model A 2/1/3, case ≤ 0.5, guideline 0.5·conf | S3 |
| E2 | expert | virtual votes α = 1 | S3 |
| E3–E5 | expert | keep band 0.15, keep ≥ 5, advisory mode < 0.5 | S2 |
| E11 | expert | 5 inherited characteristics | L2 |
| E12 | expert | π = 0.25, so π_β = 0.125 | L2 |
| E14 | expert | μ = 0.5 | Bundle |
| E16, E17 | expert | mismatch grades (`mismatch_decisions.csv`), thresholds 0.85/0.6/0.4 | C, A |
| E19 | expert | 1.0 / 0.7 / 0.45 / 0.1 for the 4 answers | L2-V |
| D2 | data-entry expert | modular_monolith star row (currently a **placeholder**) | S2, S3 |

To change a parameter, edit its row in `knowledge/style-selection/parameters.csv` and rerun; no code change is
needed. Update the description in `expert_parameters.csv` too: a test checks the two files agree.
Most E# values are **design choices**, not yet calibrated on real data. Report §6.3 lists them as future work.

---

## 11. Can the TS port be trusted?

The TypeScript port is compared with the report's original Python engine, run with η = 0 and the mean of the
quanta's weights as system weights (the engine still has S0 and SF; with η = 0, U_L1 is U_char exactly):

```bash
pnpm eval:style
```

Results on 60 randomly generated profiles (2–6 quanta):
- **60/60** profiles agree on every number to 1e-9.
- **654/654** L2 choices are the same.
- The §5 worked example gives the numbers above (gold CSVs in `knowledge/style-selection/worked-example/`, written
  by `parity_oracle.py <engine dir> --worked-example`).

The only difference is deliberate. A value that is exactly on a threshold in theory (N = 2 with the book alone, Fit =
0.5) can come out of Python's float sum as 1.9999999999999998 or 0.49999999999999994 and wrongly raise `LOW_EVIDENCE`
or `LOW_FIT`. The TS port compares thresholds with a 1e-9 margin, so it does not.

---

## 12. Style combinations per level (ADR 0011)

Real systems rarely use one style per level: "microservices + event-driven" or "microkernel + layered" are common.
`pnpm style` therefore also prints **combination plans** (`combinations` in `output.json`), next to the bundles.

**Levels.** Level 1 is the system, level 2 each quantum, level 3 the inside of one deployment unit of that quantum.
At each level the stage picks a **combination of 1 to 3 styles** (E24 `combo_max_size`).

**Tiers.** A style is *distributed* if `style_features.csv` says `multiple_nodes` (service-based, event-driven,
space-based, orchestration SOA, microservices), otherwise *atomic* (layered, modular monolith, pipeline, microkernel).
One combination stays within one tier: an atomic style next to a distributed one describes the level below, so it
is chosen there. With more than one quantum, level 1 must be distributed.

**The loop.** If the chosen combination is distributed, the stage goes one level down and chooses again; if it is
atomic, it stops (`[atomic]`). The deepest level (E24 `combo_max_depth`, 3) takes atomic styles only, so the loop
always ends.

**Score of a combination S at one level** (defaults, replaceable through `CombinationScorer` in `combine.ts`).
**Status: design choice, not validated.** No paper yet supports this formula as a whole: the max over members, the
min over pairs, the penalty terms and ρ are choices to be checked against literature and real systems (item 7).

```text
Fit(S)      = Σ_c w_c · OWA_α{score(s, c) : s ∈ S}   α = 1: the best member (max); α = 0.5: the mean of members
Cohesion(S) = min over pairs {s,t} ⊂ S of A(s, t)    intra-level fit (1 for one style)
Cross(S)    = min over u ∈ upper, s ∈ S of C(u, s)   inter-level fit with the combination one level up (1 at level 1)
Final(S)    = Fit − π_β·(1 − Cohesion) − π_β·(1 − Cross) − ρ·(|S| − 1)
```

A pair or a cross value below `c_min` makes the combination inadmissible. `ρ` (E24 `combo_size_penalty`, 0.02) keeps
an extra style only when it adds more fit than it costs. Characteristics in E11 keep the upper level's score when it is
higher, as in L2. `A(s, t)` comes from `04_compatibility/style_pair_affinity.csv`; until that file exists it is
`min(C(s,t), C(t,s))` of the nesting table and the stage says so (`STEP12-AFFINITY-PLACEHOLDER`).

**Plans.** The 3 best level-1 combinations each start a plan; below them the best combination is taken per scope.
A plan scores `B = μ·Final(level 1) + (1 − μ)·mean over quanta of the mean Final along the quantum's path`.

**What the literature says about this formula** (search of 06/12/2026; "read" = the passage itself was read,
"relayed" = read by another session of this project and not re-checked here, "not opened" = known only from a search).

| Part | Status | Sources |
|---|---|---|
| Σ_c w_c · … (additive over characteristics) | Same additive model as L1 and L2; no new claim | — |
| max over members per characteristic | **Design choice. The sources read argue against treating it as established.** | Farshidi et al. 2020 (JSS, arXiv 2005.08393) §3.8.1, read: pattern combinations "are more than aggregates of their elements", and a paired pattern can have entirely different characteristics. Harrison & Avgeriou 2007 (ECSA, LNCS 4758) §3.1 and §6, read: how patterns jointly affect quality attributes "has not been explored in detail". Crnkovic & Larsson §2, read: how a system attribute follows from its parts depends on the attribute (directly composable, architecture-related, derived, usage-dependent, environment). Canfora et al. 2005 (GECCO) Table 1, read, after Cardoso 2002: composite QoS uses a different function per attribute (sum, product, max) |
| min over pairs (Cohesion, Cross) | Partly supported: weakest-link reading of mismatch; no numbers | Abd-Allah 1996 §7.3–7.4.1, relayed: any mismatch is a potential failure of the composition. Schiex, "Possibilistic constraint satisfaction problems" (arXiv 1303.5427; year not given on the page), read: a labelling's degree in a possibilistic CSP is the inf over its constraints. Dubois, Fargier & Prade 1996: not opened |
| max, min, mean as one family | Framing only | Yager 1988 (IEEE SMC 18(1)) OWA: max, min and mean are special cases with orness 1, 0 and 0.5; known here from a summary only |
| grade values 1 / 0.7 / 0.45 / 0.1 | Design choice (E19); the source supports an ordinal scale only | Yakimovich, Bieman & Basili 1999 (ICSE), relayed |
| π_β(1 − x) penalties, ρ per extra style | Design choice; no source found | — |

Consequence: the thesis presents the combination score as a design choice with a sensitivity analysis, not as a
validated formula. Two checks would make it defensible: (1) rerun the plans with the aggregate set to the mean and to
OWA weights between max and mean, and report whether the top plans change; (2) compare the plans with the
combinations of publicly documented systems that the compatibility validation is coding.

**The orness α (E24 `combo_orness`).** The member scores are combined by an OWA operator (Yager 1988) with orness
α, the mix of max, mean and min whose orness is exactly α: `(2α − 1)·max + (2 − 2α)·mean` for α ≥ 0.5 and
`(1 − 2α)·min + 2α·mean` below. α = 1 (the default) is the max above. α is the one number that says how much a
combination rewards complementary strengths. The project chooses its value.

*Proved (short argument, `reasoning`):* with α ≤ 0.5, a combination never has a higher level-1 Final than its best
member alone. OWA_α ≤ mean, so Fit(S) ≤ Σ_c w_c · mean_s score(s, c) = mean_s Fit({s}) ≤ max_s Fit({s}); Cohesion ≤ 1
and the size penalty is ≥ 0 only lower Final(S), and at level 1 Cross = 1 for every candidate. So the model can only
recommend mixing styles if it assumes the members complement each other (α > 0.5). Tested in `step.test.ts`, with
α = 1 as the control in which some combinations do beat their best member.

**Sensitivity** (`pnpm eval:combo [knowledge dir]`, 07/12/2026): the worked example plus the 60 seeded profiles of
the parity set, over α ∈ {1, 0.75, 0.5}, ρ ∈ {0, 0.02, 0.05}, π ∈ {0.15, 0.25, 0.4}, against the baseline
(α 1, ρ 0.02, π 0.25). The profiles have no right answer, so this measures stability only.

| Data | Same top plan | Same level-1 combination | Top level-1 mixes styles |
|---|---|---|---|
| v3 table (placeholder A), over the grid | 0.38–1.00 | 0.72–1.00 | 0.00–0.31 (baseline 0.07) |
| v4 tables, all 35 practice cases (integration run, 7 December) | 0.049–1.000 | 0.344–1.000 | 0.000–0.984 (baseline 0.656) |

A mix leads at α = 0.75 on 5 of 61 profiles with ρ = 0.02 and π = 0.25. The bound applies only
to α ≤ 0.5. For example, give two characteristics equal weight and let two styles score (1,0) and (0,1).
Each singleton scores 0.5. With full cohesion, α = 0.75 and ρ = 0.02, the pair scores 0.73 at level 1.
α = 1 gives the greatest credit for specialization. Its value remains an architectural choice.

**Validation against documented systems** (`pnpm eval:combo-validate knowledge/style-selection`, v4).
The 16 systems have published architectures. Their level labels and quality drivers were coded before ranking.
Drivers get equal weight. The quantum count is unknown, so L1 admits combinations from either tier.
The L2 evaluation uses the observed L1 as its parent. Seven systems have an L2 label.

| α | ρ | hit@1 | hit@3 | mean rank | L2 hit@3 |
|---|---|---|---|---|---|
| 1 | 0 | 0.188 | 0.250 | 11.2 | 0.000 |
| 1 | 0.02 | 0.188 | 0.375 | 8.4 | 0.143 |
| 1 | 0.05 | 0.188 | 0.375 | 7.3 | 0.571 |
| 0.75 | 0 | 0.250 | 0.375 | 8.1 | 0.000 |
| 0.75 | 0.02 | 0.125 | 0.438 | 7.3 | 0.286 |
| 0.75 | 0.05 | 0.125 | 0.563 | 6.6 | 0.571 |
| 0.5 | 0 | 0.125 | 0.563 | 6.9 | 0.286 |
| 0.5 | 0.02 | 0.125 | 0.563 | 6.3 | 0.571 |
| 0.5 | 0.05 | 0.125 | 0.500 | 6.4 | 0.571 |

Cases about the observed systems are removed from the evidence pool, including PC20–PC27. Removing all practice
cases gives the same default L1 and L2 hit counts. The baseline probability of an exact L1 hit in three uniformly
drawn admissible combinations is 0.077. At the default setting, the union of the three proposed combinations
recovers 0.813 of the observed styles on average, compared with 0.750 for the three best single styles.
Exact hit@3 asks a harder question because the entire observed combination must match.

The default ranks Prime Video 13th, Supabase 26th, NiFi 25th and Airflow 15th. NiFi and Airflow include
scalability among their drivers and are coded as single-node systems. The sample is small, selected for accessible
documentation and coded within this project. Its scores describe this corpus. Independent reviewers and new systems
are needed to estimate generalization or tune α and ρ. Mimir and Loki share a vendor and design family.

### Conditional L2 error analysis

At α = 1 and ρ = 0.02, Monzo is the only exact top-three hit among seven labelled systems. All seven
labels pass the compatibility gate, and each ranking contains 21 admissible combinations. Nine other
systems have no L2 label. The evaluator conditions on the full observed L1 set, even when the predicted
L1 misses. It reuses the system's equally weighted drivers for the child because the corpus supplies
no child-specific weights. These results measure conditional retrieval on the documented cases.

The gap is the third candidate's Final minus the observed candidate's Final. A positive gap measures
how far the label misses third place. Ranks use Final rounded to nine decimals, then fewer members and
lexicographic style order to break ties. Displayed scores below use five decimals.
In the table, ED means event-driven, MS microservices, SVC service-based, MM modular monolith and MK microkernel.

| System | Observed parent → child | L2 rank | Observed Final | Gap to third | First / second / third L2 candidates |
|---|---|---:|---:|---:|---|
| Uber DOMA | MS → MK | 7 | 0.57974 | +0.01789 | pipeline / MM + pipeline / layered + pipeline |
| Monzo | MS → layered | 2 | 0.64907 | −0.00077 | MM / layered / pipeline |
| The New York Times | ED + SVC → pipeline | 6 | 0.55583 | +0.02611 | ED + SVC / layered + MK / MK + MM |
| LinkedIn | ED → pipeline | 4 | 0.60417 | +0.00238 | layered + MK / MK + MM / MK + pipeline |
| Netflix Keystone | ED → pipeline | 12 | 0.55556 | +0.06403 | ED / space-based / ED + SVC |
| Supabase | SVC → ED | 17 | 0.51458 | +0.05184 | ED + SVC / MK + MM / layered + MK |
| Sentry Snuba | ED → pipeline | 15 | 0.45833 | +0.14042 | ED / space-based / ED + SVC |

The comparisons below use the candidate at rank three as the cutoff. Fit contributions are weighted
differences in the model's pooled quality scores. They are not measurements of the deployed systems.
All seven observed children are single styles with A = 1.

- **Uber DOMA.** The microkernel label comes from service-specific plug-in interfaces. Uber also describes
  dependency layers *between* domains. The third candidate gains 0.02122 on simplicity, 0.01250 on
  evolutionary design and 0.00417 on modularity. Those gains cover its 0.02000 two-style cost. Both
  candidates have C = 1. [Uber engineering](https://www.uber.com/blog/microservice-architecture/)
- **Monzo.** The interview describes a thin business-logic layer backed by core libraries. Layered finishes
  0.00060 behind modular monolith and 0.00077 ahead of pipeline. The advantage over pipeline comes from
  simplicity alone. Its L1 ranks seventh, illustrating why this conditional hit cannot count as an
  end-to-end hit. [Monzo engineering interview](https://www.infoq.com/news/2020/08/banking-microservices/)
- **The New York Times.** The coded child is the Denormalizer, a Kafka Streams application. The nested
  observation names ED as its parent, while the system row also includes SVC. Using both parents takes the
  minimum of C(ED, pipeline) = 1 and C(SVC, pipeline) = 0.70 under mismatch #11. This costs 0.03750.
  The third candidate gains another 0.00861 in Fit and pays 0.02000 for size. Reranking all candidates
  under ED alone puts pipeline **second**, Final 0.59333. The published baseline uses the full parent.
  [NYT engineering account](https://www.confluent.io/blog/publishing-apache-kafka-new-york-times/) ·
  [Nested and same-level observations](../knowledge/style-selection/04_compatibility/observed_combinations.csv)
- **LinkedIn.** The source describes stream processing downstream of Kafka. Third-ranked MK + pipeline
  contains the observed style. Its 0.02238 performance advantage covers the 0.02000 size cost by 0.00238.
  The extra MK makes the predicted set an exact-match miss. [LinkedIn platform account](https://www.confluent.io/blog/event-streaming-platform-1/)
- **Netflix Keystone.** The source describes Kafka buffering and per-sink routing. A pipeline *inside*
  a stage is the project's interpretation of that distributed design. The third candidate gains 0.11111
  on performance and 0.04167 on reliability at equal fault tolerance. It pays 0.06875 in cross-level
  penalty and 0.02000 for size. The observed pipeline already has C = 1. [Keystone architecture report](https://www.infoq.com/news/2016/03/netflix-keystone-data-pipeline/)
- **Supabase.** The child is Realtime within the service-based platform. D1 yields C = 0.45 and a
  0.06875 penalty. The third candidate gains 0.16790 on simplicity, offset by 0.08333 on evolutionary
  design and 0.08148 on scalability. Its net Fit advantage is 0.00309 before its 0.02000 size cost.
  The first candidate includes ED with an extra style. Raising just the D1 cell to 0.70 moves the exact
  label to ninth. [Realtime architecture](https://supabase.com/docs/guides/realtime/architecture)
- **Sentry Snuba.** Snuba documents Kafka input streams and chains of consumers. Coding the inner chain
  as a pipeline follows the same project convention as Keystone. With only performance and reliability
  rated, the third candidate gains 0.16667 and 0.06250 respectively. These cover its 0.06875 cross-level
  penalty and 0.02000 size cost. The resulting 0.14042 is the largest gap, even with C = 1 for pipeline.
  [Snuba architecture](https://getsentry.github.io/snuba/architecture/overview.html)

Reproduce the per-candidate Fit, A, C, Final and weighted driver differences with
`pnpm eval:combo-validate knowledge/style-selection`. Run `pnpm tsx eval/combo-case-review.ts`
for the separate parent-scope and compatibility experiments. The [handoff source review](handoff/style-selection-4-6.md#source-review-of-three-compatibility-cells)
records how each compatibility grade was derived and what evidence could change it.

### L2 parent and driver review

The seven observations above are the fixed comparison set. The unit of analysis for the second run is the
named child application, job or service. A child driver requires a source that ties a quality goal, constraint
or guarantee to that unit. Each mapped driver receives equal weight before the existing alias conversion.
When the documented requirement has no rated equivalent, the row retains the baseline system drivers and
is marked as a proxy. The original parent scope still supplies inherited characteristic scores. The reviewed
parent style applies only to the conditional query. All four runs use the same L1 inputs, labels, held-out
practice cases, compatibility tables and scorer. The case-level evidence and links are in the
[scope records](../knowledge/style-selection/05_validation/observed_l2_scope.csv).

| System and reviewed unit | Reviewed parent | Child drivers scored | Baseline rank | Parent only | Drivers only | Both |
|---|---|---|---:|---:|---:|---:|
| Uber DOMA, one service's logic extension | microservices | evolvability, reliability | 7 | 7 | 9 | 9 |
| Monzo, one banking service's logic and libraries | microservices | maintainability | **2** | **2** | 21 | 21 |
| NYT, Denormalizer | event-driven | system proxy | 6 | **2** | 6 | **2** |
| LinkedIn, one profile attribute standardizer | event-driven | performance, fault tolerance, deployability | 4 | 4 | 11 | 11 |
| Netflix Keystone, one per-sink routing job | event-driven | fault tolerance | 12 | 12 | 5 | 5 |
| Supabase, Realtime | service-based | scalability, performance, availability | 17 | 17 | **1** | **1** |
| Sentry Snuba, one ingestion consumer | event-driven | performance, reliability | 15 | 15 | 15 | 15 |
| **Exact conditional L2 hit@3** | | | **1/7** | **2/7** | **1/7** | **2/7** |

Correcting the parent gains NYT. Changing the drivers gains Supabase and loses Monzo. Among the six cases with
scorable child drivers the baseline and reviewed results are both **1/6**, with different hits. In Monzo the
shared library allows changes without editing each service. The project maps maintainability equally to
modularity and evolutionary design. A single such driver puts layered last in this comparison. In Supabase,
event-driven and space-based tie for first at 0.59792 even with C(service-based, event-driven) = 0.45.
Alphabetical tie-breaking puts event-driven first. Neither change measures an improvement on unseen systems.

#### Do the four event-driven systems contain a pipeline?

Four of the six baseline misses carry this nested label. In all four, an L1 candidate in the baseline top three
contains event-driven. Only NYT and Keystone have an **exact** L1 hit there. The conditional L2 evaluation supplies
the observed parent regardless of L1 rank. A correct L1 member gives no automatic credit for the child.
The project's catalogue treats a pipeline as directed transformations in one deployment unit. A broker, a topic
or a diagram connecting several services documents event transport. To support nesting we also looked for a
child boundary and identifiable processing steps *within* it. This yields two well-supported instances and two
qualified interpretations of the surveyed versions.

| Case | Structural evidence at the two levels | Strength of the nested label |
|---|---|---|
| NYT | The publishing log carries asset changes. One containerized Denormalizer maintains local state, resolves referenced assets and emits bundled publications. Parallel replay and indexing concern downstream readers. The child has a consistency requirement with no rated driver here. | **Supported for the Denormalizer.** This is a stateful transformation pipeline. Strictly independent filters are not established. [NYT publishing architecture, Denormalizer and search sections](https://www.confluent.io/blog/publishing-apache-kafka-new-york-times/) |
| LinkedIn | Kafka connects publishers, processors and downstream indexes. The standardization case identifies a job per classifier with a derived output stream, isolation between teams and separate rollout of job versions. The classifier may implement a single transformation. | **Partial.** The platform has a distributed data pipeline. The cited implementation leaves the decomposition into filters inside one standardizer open. [Platform account](https://www.confluent.io/blog/event-streaming-platform-1/) · [LinkedIn engineering, data standardization](https://www.linkedin.com/blog/engineering/data-streaming-processing/moving-faster-data-streams-rise-samza-linkedin) |
| Netflix Keystone | Fronting Kafka buffers events. A routing job filters and forwards to its sink, with isolation across routes. A later platform description explicitly allows filter and projection operators per delivery job with at-least-once semantics. | **Partial for the surveyed 2016 version.** Delivery pipelines are documented. Internal operator composition is clearer in the later version and depends on route configuration. The later version supplies no retrospective driver labels here. [2016 account](https://www.infoq.com/news/2016/03/netflix-keystone-data-pipeline/) · [Netflix on Kafka](https://netflixtechblog.com/kafka-inside-keystone-pipeline-dd5aeabaf6bb) · [Later routing service](https://netflixtechblog.com/keystone-real-time-stream-processing-platform-a3ee651812a) |
| Sentry Snuba | Kafka links ingestion, subscriptions and replacement consumers. Inside one ingestion consumer, a processor converts messages to rows, the consumer batches rows into inserts and sends them to ClickHouse. The documented at-least-once batch guarantee and batching efficiency both apply to ingestion. | **Supported for the ingestion consumer.** The outer topic graph and the inner transformation sequence can be identified separately. [Deployment and ingestion](https://getsentry.github.io/snuba/architecture/overview.html) · [Snuba consumer implementation guide](https://getsentry.github.io/snuba/architecture/consumer.html) |

**Why a documented child can rank low.** The model gives C(event_driven, pipeline) its maximum value, 1.
This removes a penalty. It awards no additional Fit for a Kafka topic, a batcher or a sequence of transformations.
The conditional validator supplies quality weights and an empty structural context. It ranks 21 admissible
singletons and combinations. The catalogue puts event-driven and pipeline in different deployment tiers,
so their nesting is evaluated across levels. A same-level pair cannot represent this nesting. Four observations
of the pair in the corpus are evaluation targets and do not add four votes to the scorer.
[Compatibility table](../knowledge/style-selection/04_compatibility/style_compatibility.csv) ·
[Style features](../knowledge/style-selection/04_compatibility/style_features.csv) · [Scorer](../src/steps/12-style/combine.ts)

The book input rates pipeline performance at 0.4 and event-driven performance at 1.0 before evidence pooling.
For Snuba the reviewed driver set matches the original, and pipeline at 0.45833 trails the third candidate by
0.14042. For LinkedIn the baseline's third candidate already contains pipeline with an extra microkernel. The
reviewed drivers move pipeline to eleventh. For Keystone the sole evidenced driver is inherited fault tolerance.
The parent brings pipeline and the top three singletons to **the same Final of 0.75000**. The deterministic
tie order puts pipeline fifth. NYT's baseline penalty comes from the additional service-based parent. Under
event-driven alone it ranks second. These are different failure modes within the same nominal style pair.
[Book inputs](../knowledge/style-selection/01_book/architecture_style_ratings.csv) · [Inheritance parameters](../knowledge/style-selection/parameters.csv)

Reproduce all four configurations with `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection`.
The command prints every exact rank, the child driver set or proxy, Final, C and the top three scores.
This was a retrospective source review after inspecting the misses. A second coder should independently
verify the child boundaries and drivers, especially for the two partial labels, before revising the corpus.

### Snuba and the L2 structure experiment

**Question.** Does evidence of a processing sequence inside one child unit help recover its observed
style after correcting the parent and quality drivers? The paired control is the reviewed **2/7** above.
Each run uses the same seven labels, parent scopes, driver weights, held-out practice cases, C/A gates and
21 admissible candidates per system. L1 is scored before the intervention. Scores describe retrieval of
documented architectures, with no throughput or availability measurements taken from the deployments.

**What the Snuba label describes.** Kafka topics connect independently running consumers. Inside the
documented Python ingestion consumer, a message processor turns a Kafka message into rows, the batcher
combines the rows into a ClickHouse insert, and the consumer submits it. Converting and batching are two
identifiable transformations of the same flow. Their presence supports a local pipeline even if workers
parallelize part of the work. The consumer's at-least-once batch guarantee supports reliability as a driver.
Deduplication also depends on the storage engine. The query API and synchronous test inserts have different
requirements and are outside this label. [Consumer implementation](https://getsentry.github.io/snuba/architecture/consumer.html) ·
[Ingestion and delivery guarantees](https://getsentry.github.io/snuba/architecture/overview.html)

**Reconstructing rank 15.** At weights 0.5 for performance and 0.5 for reliability, the two pipeline cells
are 0.41667 and 0.50000. Performance gets a two-star book rating (normalized to 0.25) and a neutral Model A
rating (0.50), each of mass 2. With Beta(1,1), the pooled score is (1 + 2×0.25 + 2×0.50)/(2 + 2 + 2) = 5/12.
Reliability has only the neutral three-star book rating. The survey's at-least-once guarantee identifies
*which quality matters* for Snuba. It is not an additional rating for pipeline in the reference pool.
Neither quality inherits an L1 score. With one member, A = C = 1, all penalties are zero and Final = 11/24.
[Evidence pooling](../src/steps/12-style/evidence.ts) · [Ratings conversion](../src/steps/12-style/knowledge.ts)

| Snuba control candidate | Performance | Reliability | Fit | Compatibility and size deductions | Final |
|---|---:|---:|---:|---:|---:|
| #1 event-driven | 0.75000 | 0.50000 | 0.62500 | 0 | 0.62500 |
| #2 space-based | 0.75000 | 0.62500 | 0.68750 | 0.06875 | 0.61875 |
| #3 event-driven + service-based | 0.75000 | 0.62500 | 0.68750 | 0.06875 + 0.02000 | 0.59875 |
| #15 pipeline | 0.41667 | 0.50000 | 0.45833 | 0 | 0.45833 |

Fourteen candidates outscore pipeline. At the cutoff, the two-style candidate takes performance from
event-driven and reliability from service-based because α = 1 takes the best member per driver.
Its weighted advantages are 0.16667 and 0.06250. After deductions it still leads pipeline by 0.14042.
These numbers locate the loss in the quality scores and explain why the maximum nesting grade cannot fix it.

**Two experiments.** First supply the child's coded `workflow_shape` to the existing evidence pool.
This can change practice-case similarity and activate a guideline. Code a sequential chain only when the source
identifies two ordered transformations within the unit. An input topic, a single classifier, or forwarding to a
sink is insufficient. NYT updates a local asset representation before assembling dependent assets, and Snuba
converts then batches. Uber has a provider extension and Supabase a published event stream. The sources leave
the corresponding inner workflow unknown for Monzo, LinkedIn and the surveyed Keystone version.
[Scope records with source links](../knowledge/style-selection/05_validation/observed_l2_scope.csv)

The second experiment starts afresh from the reviewed control. Add a fixed bonus once to each admissible
candidate containing pipeline when the local chain is documented. Equally adjusted scores retain control order.
The reference bonus was set at 0.10 before running this experiment. It is an exploratory score increment in
Final units. The sweep shows how much the conclusion depends on its magnitude. The following are **exact-set ranks**.

| System | Control | Workflow in evidence pool | Bonus 0.05 | Bonus 0.10 | Bonus 0.15 | Bonus 0.20 |
|---|---:|---:|---:|---:|---:|---:|
| Uber DOMA | 9 | 9 | 9 | 9 | 9 | 9 |
| Monzo | 21 | 21 | 21 | 21 | 21 | 21 |
| The New York Times | 2 | 2 | 1 | 1 | 1 | 1 |
| LinkedIn | 11 | 11 | 11 | 11 | 11 | 11 |
| Netflix Keystone | 5 | 5 | 5 | 5 | 5 | 5 |
| Supabase | 1 | 1 | 1 | 1 | 1 | 1 |
| Sentry Snuba | 15 | 15 | 10 | 9 | 6 | 4 |
| **Exact conditional hit@3** | **2/7** | **2/7** | **2/7** | **2/7** | **2/7** | **2/7** |

In Snuba the workflow changes some competitors' evidence mass. The pipeline performance and reliability
cells still contain exactly the book and Model A inputs listed above. The direct 0.10 bonus lifts pipeline
to 0.55833 and ninth. At 0.20 its 0.65833 places fourth. **All three leaders now contain pipeline.** They
are microkernel + pipeline (0.68460), layered + microkernel + pipeline (0.66460), and microkernel +
modular monolith + pipeline (0.66460). In the control those same supersets already lead the singleton
at 0.48460, 0.46460 and 0.46460. Any common additive bonus preserves those differences, so this rule
alone can never put the Snuba singleton in the top three. The extra members improve the pooled performance
score enough to cover the current size penalty. The member review below found a separate extension
mechanism for microkernel. Layered and modular monolith still lack evidence at this scope.

**Why Monzo moved earlier.** The switch from rank 2 to 21 happened in the *driver review*. Monzo's parent
remained microservices and its L1 rank remained 7. With the system proxy, the four equally weighted scores
for layered were deployability 0.58824 and scalability 0.75496 (both inherited from microservices),
flexibility 0.50000 and simplicity 0.75309. Their mean was 0.64907, only 0.00077 ahead of third. At the
reviewed service scope the interview supports maintenance through shared libraries. The project's maintainability
alias gives evolutionary design and modularity 0.5 weight each. Layered scores 0.40000 on both, for Final
0.40000 and rank 21. That coding choice changes the question being scored. Monzo still documents a business
logic layer over core libraries. Within the new structural runs it stays at 21, and a regression check also
compares the complete Monzo result before and after changing Snuba's workflow alone.
[Monzo engineering interview](https://www.infoq.com/news/2020/08/banking-microservices/) ·
[Driver mapping](../src/steps/12-style/knowledge.ts)

Run `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --structure` to print all ranks, all 21
Snuba candidates and their component scores, pipeline evidence items, and the two Monzo driver profiles.
The signal is coded retrospectively from descriptions also used to assign labels, with two documented chains
and no independent negative set. It tests how known structure changes reconstruction. Applying it to a design
decision would require comparable evidence available before style selection and independent evaluation.

### Evidence for each additional L2 style

**Rule.** Start with the reviewed 2/7 control and its admissible, ranked L2 candidates. Keep singleton
hypotheses eligible. For a candidate containing two or more styles, require a separately identifiable
mechanism for **every member** in the same reviewed child unit. There is no privileged first style in a
set. Evidence for the parent cannot qualify the child. A single source can document two distinct mechanisms.
Partial evidence or an unrecorded mechanism leaves a member unconfirmed for combination purposes. This
expresses the limits of the available documentation. It does not establish that the mechanism is absent.
The filter reads the case's evidence ledger without using its observed label. Original grades, labels,
driver weights, admissibility checks and scores are held fixed. The optional chain bonuses reproduce the
two previously reported settings. [Case-by-style ledger](../knowledge/style-selection/05_validation/l2_member_evidence.csv)

**What qualifies.** For pipeline, identify two successive transformations in one unit. For microkernel,
identify a host, an extension contract and how a provider is selected or registered and invoked. For
event-driven, identify local event dispatch to subscribers. Layered requires distinct technical strata
and a documented dependency direction. Modular monolith requires domain module boundaries in a shared
deployable. The other catalogue styles would require same-scope evidence of their own mechanism, such as
independently operating services, a distributed data grid, or centrally coordinated service composition.
Kafka usage, a generic library, a quality rating or the mere existence of classes cannot qualify an added style.

**Snuba corrects the earlier interpretation.** The Python consumer's row transformation and batching support
pipeline. Separately, a dataset-specific processor implements the `DatasetMessageProcessor` contract.
Subclass registration makes a processor selectable in storage YAML. The consumer dispatches message conversion
through the configured processor, then performs batching and insertion. This meets the local host/extension
criterion. It does not establish a microkernel classification for all of Snuba. The reviewed sources supply
neither a technical layer dependency rule nor domain-module boundaries inside this consumer. Accordingly,
`microkernel + pipeline` survives, while both three-member supersets previously leading at +0.20 are dropped.
The frozen exact label remains `pipeline`. Independent adjudication can now examine whether the composite
should also be accepted in a future label set. [Consumer and processor contract](https://getsentry.github.io/snuba/architecture/consumer.html)
· [Writable storage configuration](https://getsentry.github.io/snuba/configuration/writable_storage.html)

**Metrics.** Each system contributes one vote. Exact hit@3 requires equality of the entire observed set
with one of the first three candidates. Containment@3 requires at least one of those candidates to contain
the observed style (all seven labels are singletons). A candidate can therefore trigger containment while
missing exact. Values below are **exact hits / containment hits**, each out of seven systems.

| Candidate policy | No bonus | +0.10 chain bonus | +0.20 chain bonus |
|---|---:|---:|---:|
| Reviewed control, all admissible combinations | 2 / 2 | 2 / 2 | 2 / 3 |
| Require support for every member of a combination | **3 / 3** | **3 / 4** | **4 / 4** |
| Singletons only (candidate-count control) | 3 / 3 | 4 / 4 | 4 / 4 |

| System | Member evidence in the reviewed child | Exact rank before → after gate, no bonus | Exact rank with gate +0.10 | Contains at +0.10 |
|---|---|---:|---:|---|
| Uber DOMA | Service-defined provider contract and registered logic extensions | 9 → 3 | 3 | Yes |
| Monzo | Logic over shared libraries, strict layering only partially supported | 21 → 7 | 7 | No |
| NYT | Denormalizer updates local state and assembles dependent assets | 2 → 2 | 1 | Yes |
| LinkedIn | Separate classifier jobs, inner chain only partially supported | 11 → 5 | 5 | No |
| Netflix Keystone | Per-sink filter and forward, internal chain only partially supported in the surveyed version | 5 → 5 | 5 | No |
| Supabase | Local PubSub plus a separate CDC driver dispatch contract | 1 → 1 | 1 | Yes |
| Sentry Snuba | Local processing chain and configured dataset processor | 15 → 6 | 4 | **Yes, via the pair** |

The gate reduces 21 candidates to seven singletons in six systems. Supabase documents two mechanisms,
but event-driven and microkernel occupy different deployment tiers under the existing same-level rule.
Snuba retains eight candidates, including its supported pair. With the gate alone, Uber accounts for
the third exact hit. Restricting all cases to singletons produces the same 3/7. Thus the gate-only gain
can already be explained by removing competing multi-style candidates from a singleton-labelled corpus.
[Supabase CDC dispatch](https://github.com/supabase/realtime/blob/main/lib/realtime/postgres_cdc.ex) ·
[Realtime PubSub](https://supabase.com/docs/guides/realtime/architecture)

At +0.10 Snuba's pair ranks third (0.58460) and the exact singleton fourth (0.55833). This is the extra
containment hit. The singletons-only control discards the supported pair and moves pipeline into third.
At +0.20 the gate gives first place to the pair (0.68460) and second to pipeline (0.65833). The larger
bonus is a sensitivity run. The evidence was coded retrospectively using the systems that supplied the
targets. Generalization and the ability to recover true multi-style labels need independent coding and
held-out cases that actually contain such labels.

Run `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --member-evidence` for every top three,
candidate count, exact rank and both binary outcomes in all nine comparisons.

### Frozen evaluation on three new composite L2 labels

Commit `349955e` recorded the three new systems, observed sets, scope, quality drivers, per-member evidence,
primary comparison and sensitivity settings before the first ranking. All three were retained. The original
seven labels were kept for a paired comparison. Across all ten queries the union holdout retained 15 of 35
practice cases, the same 15 as the historical holdout. The input ledger supplies mechanisms to the member
filter. The observed set is used only to measure retrieval. Both were coded by the same reviewer.
[Frozen protocol](../knowledge/style-selection/05_validation/multistyle_l2_protocol.md) ·
[Labels and drivers](../knowledge/style-selection/05_validation/multistyle_l2_cases.csv) ·
[Member evidence](../knowledge/style-selection/05_validation/multistyle_l2_member_evidence.csv)

| Parent and child unit | Frozen exact L2 set | Evidence at that unit |
|---|---|---|
| Astronomy Shop microservices → OpenTelemetry Collector, demo 2.0.2 | microkernel + pipeline | The trace configuration orders transform and batch in one Collector. Named component factories implement the host's processor contract. This is a reference deployment. [Demo architecture](https://opentelemetry.io/docs/demo/architecture/) · [Trace configuration](https://github.com/open-telemetry/opentelemetry-demo/blob/2.0.2/src/otel-collector/otelcol-config.yml) · [Batch factory](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.120.0/processor/batchprocessor/factory.go) |
| Event-driven Pod scheduling loop → Kubernetes v1.33 scheduler | microkernel + pipeline | One scheduling cycle filters nodes, then scores the feasible set. The in-process framework separately registers and invokes profile-enabled plugins. The label excludes remote extenders. [Scheduling framework](https://v1-33.docs.kubernetes.io/docs/concepts/scheduling-eviction/scheduling-framework/) · [Filter-to-score path](https://github.com/kubernetes/kubernetes/blob/v1.33.0/pkg/scheduler/schedule_one.go) · [Registry](https://github.com/kubernetes/kubernetes/blob/v1.33.0/pkg/scheduler/framework/plugins/registry.go) |
| Service-based OpenStack → Keystone 27.0.0 Identity API worker | layered + microkernel | On the user lookup path, HTTP resources delegate to a manager which calls the backend. The backend has a separate configuration-driven extension contract. This codes technical layers on the scoped path. [OpenStack logical architecture](https://docs.openstack.org/install-guide/get-started-logical-architecture.html) · [Keystone architecture](https://docs.openstack.org/keystone/2025.1/getting-started/architecture.html) · [Identity manager](https://github.com/openstack/keystone/blob/27.0.0/keystone/identity/core.py) |

Each cell below gives **exact hits / full-set containment hits**. The column heading supplies the
denominator for each count. Containment requires all observed styles in **one** top-three candidate.
Counts in the pooled column add case outcomes from both cohorts. A singleton-only policy necessarily
misses both metrics for every multi-style target, even if its top three include both members separately.

| Chain bonus | L2 candidate policy | New (3) | Historical (7) | Pooled (10) |
|---|---|---:|---:|---:|
| **0 (primary)** | All admissible | 0 / 0 | 2 / 2 | 2 / 2 |
| **0 (primary)** | Per-member evidence | 0 / 0 | 3 / 3 | 3 / 3 |
| **0 (primary)** | Singletons only | 0 / 0 | 3 / 3 | 3 / 3 |
| 0.10 | All admissible | 1 / 1 | 2 / 2 | 3 / 3 |
| 0.10 | Per-member evidence | 2 / 2 | 3 / 4 | 5 / 6 |
| 0.10 | Singletons only | 0 / 0 | 4 / 4 | 4 / 4 |
| 0.20 | All admissible | 2 / 2 | 2 / 3 | 4 / 5 |
| 0.20 | Per-member evidence | 2 / 2 | 4 / 4 | 6 / 6 |
| 0.20 | Singletons only | 0 / 0 | 4 / 4 | 4 / 4 |

| New case | Unfiltered rank, primary | Filtered rank, primary | Filtered rank, +0.10 | Filtered rank, +0.20 |
|---|---:|---:|---:|---:|
| Astronomy Shop | 10 | 4 | 3 | 1 |
| Kubernetes scheduling loop | 9 | 4 | 2 | 1 |
| OpenStack Identity | 5 | 5 | 5 | 5 |

Each new case starts with 21 admissible candidates. The member filter retains the documented pair and
seven singletons. Without a chain bonus, the two pipeline pairs both miss third by 0.02000, the current
cost of a second member. At +0.10, Kubernetes already hits without the gate; Astronomy Shop supplies the
one extra composite hit from filtering at that setting. At +0.20 both pairs also hit unfiltered. OpenStack
has no chain bonus. Its flexibility driver gives both singleton members 0.50000; the pair scores 0.48000
after the size cost. Its two members appear separately in the top three, so both full-set metrics miss.

The gate alone improves the pooled result only through a historical singleton hit. Its advantage on new
composites occurs at the intermediate sensitivity setting. Two cases share the same label and workflow,
and the third uses a different pair. Source selection favored well-documented architectures. Mechanism
coding and labels draw on overlapping evidence and have no independent human adjudication. These results
support a reproducible case comparison, not a population accuracy estimate or a new production default.

Run `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --multistyle` to reproduce the three
cohorts, all nine policy/bonus comparisons and the per-case top three, ranks and scores.

### OpenStack Keystone: flexibility and the L2 size cost

The frozen target is the Identity API worker's user lookup, under the service-based OpenStack parent.
Resource → identity manager → backend establishes the technical dependency direction. The manager resolves an
implementation of the backend contract from configuration. These distinct mechanisms admit the pair through
the member filter. The source ties flexibility to choosing a backend appropriate to a deployment, including
SQL or LDAP. Admission gives the pair no extra quality points. [Keystone architecture](https://docs.openstack.org/keystone/2025.1/getting-started/architecture.html)
· [Identity backends](https://docs.openstack.org/keystone/latest/contributor/services.html)

**Why fifth.** The input checker recognizes flexibility through the book mapping used by S2.
The L2 combination scorer uses S3 cells keyed by canonical quality name. Its alias conversion leaves
`flexibility` intact. After the union holdout, all eight L2 styles have zero evidence mass at that key.
Each receives the prior mean of 0.50000. Flexibility is outside the inherited E11 qualities. With
α = 1 the best of two identical values is still 0.50000. The observed pair has A = 1 and C = 1,
so its only deduction is 0.02 for its second member. Four singletons have full compatibility and score
0.50000: layered, microkernel, modular monolith and service-based. The pair scores 0.48000, first among
the tied pairs by the stable ordering. Setting the size cost to zero merely ties it with the four singletons.
After rounding Final to nine decimals, the scorer prioritizes fewer styles, then lexical order. Its
ordinal rank therefore remains fifth despite sharing the best score.
[Book mapping](../knowledge/style-selection/char_map.csv) · [Book filter](../src/steps/12-style/rank.ts)
· [Evidence pool](../src/steps/12-style/evidence.ts) · [Tie order](../src/steps/12-style/combine.ts)

**Two factors, four reruns.** Cross Keystone's direct child driver with an exploratory projection of its
book mapping onto S3 (scalability 0.50, deployability 0.25, evolutionary 0.25), and cross each with the
default and zero L2 size costs. Only Keystone's child weights vary on the driver axis. All ten systems
receive the selected size cost at L2. Parent weights, labels, L1 scoring, member evidence, holdout,
compatibility and the zero chain bonus are fixed. The mapping was defined for book filtering; the
Keystone source gives no numeric importance to scaling or deployability. Dropping its only driver would
leave no observed quality to score. The projection is a sensitivity test, not a replacement label.

| Keystone child weights | Cost per added style | Pair Fit | Pair Final | Rank of 21 | Rank after member filter (8) |
|---|---:|---:|---:|---:|---:|
| Direct flexibility | 0.02 | 0.50000 | 0.48000 | 5 | 5 |
| Direct flexibility | 0 | 0.50000 | 0.50000 | 5 | 5 |
| Projected mapping | 0.02 | 0.53125 | 0.51125 | 9 | 5 |
| Projected mapping | 0 | 0.53125 | 0.53125 | 9 | 5 |

The projection adds 0.03125 to the pair at either cost, and removing the cost adds 0.02000 under either
driver encoding. The interaction in the pair score is zero. Under projection the service-based parent supplies
scalability 0.50000 and deployability 0.62500 through E11. Microkernel supplies evolutionary 0.50000.
These three values already give the microkernel singleton the pair's entire Fit. Layered has no additional
quality advantage under the max-over-members rule. Event-driven reaches 0.65000 after its cross-level penalty.
Thus the pair's absolute score improves while its unfiltered position worsens. With the member filter and
zero cost, the pair still sits behind event-driven, space-based, service-based and the tied microkernel singleton.

**Results across ten systems.** Each entry gives exact hits and full-set containment hits, both out of ten.
Containment requires the entire observed set in a single top-three candidate. The singletons-only control
cannot retrieve Keystone's pair. All four settings give 0/3 on both metrics for the three frozen composite
cases under all three policies.

| Driver at Keystone | L2 size cost | All candidates (exact / contains) | Member filter | Singletons only |
|---|---:|---:|---:|---:|
| Direct | 0.02 | 2 / 2 | 3 / 3 | 3 / 3 |
| Direct | 0 | 1 / 2 | 3 / 3 | 3 / 3 |
| Projected | 0.02 | 2 / 2 | 3 / 3 | 3 / 3 |
| Projected | 0 | 1 / 2 | 3 / 3 | 3 / 3 |

| System | Unfiltered direct rank, cost 0.02 → 0 | Unfiltered projected rank, cost 0.02 → 0 | Filtered rank in all four |
|---|---:|---:|---:|
| Uber DOMA | 9 → 12 | 9 → 12 | 3 |
| Monzo | 21 → 21 | 21 → 21 | 7 |
| The New York Times | 2 → 12 | 2 → 12 | 2 |
| LinkedIn | 11 → 15 | 11 → 15 | 5 |
| Netflix Keystone | 5 → 5 | 5 → 5 | 5 |
| Supabase | 1 → 1 | 1 → 1 | 1 |
| Sentry Snuba | 15 → 15 | 15 → 15 | 6 |
| OpenTelemetry Astronomy Shop | 10 → 10 | 10 → 10 | 4 |
| Kubernetes scheduling control loop | 9 → 10 | 9 → 10 | 4 |
| OpenStack Identity | 5 → 5 | 9 → 9 | 5 |

NYT accounts for the lost unfiltered exact hit when the size cost is removed. Its pipeline still occurs
in the top three as part of a larger set. Changing only Keystone's driver reproduces the other nine
rankings at each cost. Netflix Keystone and OpenStack Identity are different observations.

Run `pnpm tsx eval/combo-l2-scope.ts knowledge/style-selection --keystone-ablation` to reproduce both
metrics, candidate lists, S3 source mass, inherited contributions, penalties and tie positions. The
experiment leaves the frozen labels and production settings intact. The empirical question for independent
coding is which directly rated quality, if any, describes substituting an identity backend at this scope.

### Blind P1 panel and D3 candidate review

Two Codex judges returned separate forms for inputs frozen at `64e56c5`. Each coded 196 P1 items and
four fields on each of 19 D3 candidates. They had separate conversation contexts but shared a model
configuration, source list and workspace. This measures reproducibility under that setup. Neither
human agreement nor an independently sampled architecture benchmark follows from it. Replay checks
the frozen project inputs and nine submission/form digests. The unit of exact agreement is the entire
label set for one question, with set order normalized. The 196 P1 items include repeated systems and
108 compatibility cells. Pooling their κ values would obscure differences in the tasks.
[Protocol and replay](handoff/p1-llm-panel/PROTOCOL.md) · [All task-level results](handoff/p1-llm-panel/REPORT.md)

| Comparison | Exact agreement | Cohen’s κ |
|---|---:|---:|
| Original 16 systems, L1 / L2 / system drivers | 13/16 · 10/16 · 2/16 | .789 · .549 · .104 |
| Historical seven, parent / unit boundary | 6/7 · 4/7 | .767 · .192 |
| Historical seven, child style set / child driver set | 6/7 · 2/7 | .829 · .255 |
| Three frozen composites, parent / boundary / child styles / child drivers | 3/3 · 3/3 · 3/3 · 0/3 | 1 · undefined · 1 · −.125 |
| Eligible C grades / C applicability / A grades | 59/63 · 70/72 · 34/36 | .868 · .860 · .912 |

Across P1 the judges matched on 152/196 questions. The C grade denominator includes only cells both
judges considered applicable. C applicability uses all 72 directed cells. C and A *grades* use linear
weights for κ. Other rows use nominal κ. Both judges assigned the same boundary to all three composite
cases, so chance-corrected boundary agreement is undefined there.

**Implications for L2.** Both judges recovered all three frozen composite child-style sets. The
zero-chain-bonus retrieval experiment above scored 0/3 on them. This supports examining how the scorer
orders eligible combinations. The judges also gave different child-driver sets on all three. For
OpenStack both included flexibility and security, and B additionally included maintainability. That
overlap gives the human reviewer specific qualities to check on the user lookup path. The forms supply
no numeric weights for the projected Keystone experiment.

Of the historical seven, both judges matched the frozen child set on four. Both added microkernel to
Snuba’s pipeline and to Supabase’s event-driven child, yet they disagreed about the unit boundary in
both cases. For LinkedIn, A returned event-driven within one unit, B returned no evidenced child style
and a cross-unit boundary, and the frozen target is pipeline. Reconcile the service version, process
boundary and interface on those three cases before revising a target. The existing ten-system hit@3
continues to use its original labels. [Scoped labels and judge evidence](handoff/p1-llm-panel/REPORT.md#scoped-child-style-sets)

**Compatibility.** The judges agreed with each other and differed from v4 on 26/36 A cells and 45/72 C
cells (including applicability). Each matched v4 on only 8/36 A cells. Both graded the generic
C(service-based, event-driven) as naturally fitting and A(microservices, orchestration SOA) as requiring
extra effort. The project grades both risky. For A(layered, modular monolith) all three agreed on a
natural fit. The first two differences concern whether the child splits the deployment and who owns
workflow control. The generic form did not ask judges to reconstruct Supabase’s release units or Prime
Video’s historical VQA deployment. The observations support reviewing those assumptions with a human
before changing a grade. [Cell-level comparison](handoff/p1-llm-panel/rule-comparison.csv)

**D3.** The judges agreed on 67/76 fields and on all four fields for 11/19 candidates. The last two
columns below distinguish the fields on which both judges differ from the frozen project coding from
those where the judges themselves differ. Source recovery identified the separate pilot cohort PC-P01–PC-P17. The two forms cover zero of its 17 systems by pilot ID.
[Three-way comparison by field](handoff/p1-llm-panel/d3-project-comparison.csv)

| D3 field | Judges agree | Nominal κ | All three agree | Judges agree on another label | Judges differ |
|---|---:|---:|---:|---:|---:|
| Source style | 17/19 | .862 | 12 | 5 | 2 |
| Destination style | 19/19 | 1.000 | 12 | 7 | 0 |
| Label confidence | 16/19 | .694 | 9 | 7 | 3 |
| Outcome | 15/19 | .582 | 13 | 2 | 4 |

An adjudicator who reads only the nine D3 disagreements would miss **21 fields** where both judges
departed from the project coding. For example, on PC19 both read the destination as event-driven
while the project records pipeline. Check the platform and per-sink routing scopes against the source
dated to the transition. On PC15 both returned an unspecified destination with low confidence and
reported insufficient access to the thesis. Source recovery takes priority over choosing a style there.
The coordinator’s decision sheet was blank. Human source verification and a result for the official
pilot remain open. [Judge A’s method](handoff/p1-llm-panel/judge-a/method.md) · [Judge B’s method](handoff/p1-llm-panel/judge-b/method.md)

---

## 13. Why the source strength of the book is m = 2

This section answers "why m = 2?" for the Beta pooling of §4. Claims are tagged: **[proved]** is algebra on the
formula of §4, **[run]** is copied from `pnpm tsx eval/style-m-sweep.ts` on this commit, **[cited]** comes from a
source listed in §15 (with how far it was read), **[choice]** is a design choice that no source fixes.

### 13.1 What m means

The pooled score of one (style, characteristic) cell is

```text
score = (Σ m·x + α) / (Σ m + 2α)        α = 1 today (E2), so "+1 / +2"
```

- **It is the Beta Reputation System with weighted feedback.** In BRS a rating is a pair (r, s) of positive and
  negative evidence and the expectation is (r + 1)/(r + s + 2); §2.7 of the paper lets a single rating be split into
  r and s whose sum is a chosen *normalisation weight*, so that heavier ratings move the score more, and §2.5
  discounts each rating by the reputation of whoever gave it [Jøsang & Ismail 2002, cited]. Our formula is that
  scheme with r = m·x and s = m·(1 − x): **m is the normalisation weight of one source's rating**. BRS does not say
  what the weight should be; it leaves it to the application.
- **m is an equivalent sample size.** A Beta(a, b) distribution is worth a + b observations: after n more
  observations the sum becomes a + b + n [Morita, Thall & Müller 2008, cited]. So m = 2 says "one star rating of the
  book counts as much as 2 independent observed projects", and the prior α = β = 1 is itself worth 2 observations.
  The value W = 2 for the prior is the usual choice in subjective logic: it is the uniform prior on a binary frame,
  and a larger W makes the score insensitive to new evidence [Jøsang 2016 tutorial, cited].
- **m is a discount on borrowed evidence.** The power prior raises the likelihood of historical data to a power
  a0 ∈ [0, 1] to control how much that data counts [Ibrahim & Chen 2000; Ibrahim et al. 2015, cited]. A book rating
  is borrowed evidence of the same kind: it summarises many systems the authors saw, but publishes no count n, so
  a0·n cannot be computed and m has to be **elicited** as an equivalent sample size [choice].

### 13.2 What m does not do

- **Only ratios matter [proved].** Multiplying every m and α by the same k > 0 leaves every score unchanged, so
  "m = 2" has no meaning on its own. What it fixes is m_book relative to the prior (α) and to the other sources.
- **With the book alone, m_book cannot change any ranking [proved].** If every cell that a decision reads has only
  the book, each score is 0.5 + λ·(v − 0.5) with the same λ = m_book/(m_book + 2α) for every cell (§6.3). Then
  U_char = 0.5 + λ·(F − 0.5) with F the book fit of S2 (weights sum to 1); the inheritance max of §6.1 keeps the
  form because max of two increasing maps with the same λ is that map of the max; the penalty λ·π·(1 − C) is
  scaled by the same λ; and B is a mean of such terms. Every comparison is between two values of one increasing
  affine map, so the L1 order, every L2 choice and the bundle order are the same for any m_book > 0 and any α > 0.
  Since ADR 0009 removed the structural fit term (η·SF was not scaled by λ), only non-book evidence breaks this.
- So **m_book matters only through its ratio to the non-book sources.** Today one book rating weighs as much as
  one EXTRACTED Model A row (2), less than a MEASURED one (3), and as much as 4 practice cases that match the scope
  perfectly with high confidence (4 × 0.5) or 4 high-confidence guidelines.

### 13.3 Why 2 is a reasonable value

1. **The book is as strong as the prior [choice].** With m_book = 2α the book-only uncertainty
   u = 2α/(2α + m_book) is 0.5 and λ = 0.5: the book removes half of what we do not know, and no single source can
   push a score outside [0.25, 0.75] (§4.1). With no calibration data, the midpoint is the least committal value.
2. **A single case cannot overturn the book, a handful can [choice].** Practice cases weigh at most 0.5, so it takes
   about four well-matched, well-documented migrations against the book's rating to move the score past neutral.
   That matches how the sources are used: the book rates styles in general, a case is one organisation's outcome.
3. **The ranking is stable for m_book ≥ 2, not below it [run].** On the §5 worked example (4 quanta, 12 L2 choices),
   rerun on 07/12/2026 after ADR 0009 (weights from the 4.5 hand-off, no structural fit), with the knowledge the
   worked-example gold uses (practice cases PC01–PC19, v3 compatibility table):

| Setting | L1 order | Bundle order | L2 choices that change |
|---|---|---|---|
| default (m_book 2, α 1) | ED 0.556 > SVC 0.548 > MS 0.515 > SB 0.514 | ED 0.601 > MS 0.581 > SVC 0.572 | — |
| m_book 0.5 | ED 0.523 > SVC 0.519 > SB 0.506 > MS 0.501 | ED 0.544 > SB 0.534 > SVC 0.534 | 6 |
| m_book 1 | ED > SVC > SB > MS | ED 0.568 > SB 0.551 > SVC 0.551 | 5 |
| m_book 4 | same order | same order | 0 |
| m_book 8 | same order | same order | 0 |
| α 0.5 | same order | same order | 0 |
| α 2 | ED > SVC > SB > MS (SB and MS tie at 0.509) | ED 0.567 > SB 0.549 > SVC 0.548 | 4 |
| all non-book m × 0 | same order | same order | 0 |
| all non-book m × 2 | same order | same order | 1 (Q4 under SVC) |

   ED = event_driven, MS = microservices, SB = space_based, SVC = service_based. The top style (ED) never moves.
   Below it, microservices and space_based are 0.001 apart at the default, so any setting that weakens the book
   relative to the prior or the other sources (m_book ≤ 1, α = 2) swaps them, which brings space_based into the
   bundles and changes 4–6 L2 choices. m_book ≥ 2 and α ≤ 1 give the default result. The script fails if the default
   does not reproduce the worked-example gold. **Not claimed:** this is one profile, chosen by the report, not a
   sample of real systems; it shows the sensitivity of this example, not that 2 is the best value. (The table
   before ADR 0009, with the structural fit, was stable down to m_book = 0.5; see git history of this section.)

### 13.4 How to replace the choice with a calibration

- **Elicit it as an equivalent sample size**: ask the expert panel "how many independent, well-documented projects
  would you need to see to be as convinced as by one star rating of the book?" Morita et al. use ESS exactly as "a
  readily interpretable index of a prior's informativeness".
- **Fit it on labelled cases** when a test set exists (E1 "how to calibrate": Hit@3): sweep m_book and the non-book
  scale, keep the value with the best leave-one-out Hit@3, and report the plateau, not a single point.
- **Estimate source reliability from agreement** once several sources rate the same cells (§14.4).

For the report: "m_book = 2 is an elicited equivalent sample size equal to the strength of the uniform prior
(W = 2); scores and rankings depend only on its ratio to the other sources; on the worked example the top style is
unchanged for m_book ∈ [0.5, 8] and α ∈ [0.5, 2], and the full L1 and bundle orders are unchanged for m_book ≥ 2
and α ≤ 1."

---

## 14. How reliable is each source of the S2/S3 dataset

Today every non-book m is scaled by a three-level label: `CONF = { high: 1, medium: 0.6, low: 0.3 }`
(`evidence.ts`), filled in by hand per row. The literature below gives each label a defined meaning. Nothing in this
section is implemented; §14.5 is a proposal for the architect of the project to accept or reject.

### 14.1 Two separate questions: who said it, and is it true

Intelligence analysis rates every report on two independent scales: **reliability of the source** (A completely
reliable … E unreliable, F cannot be judged) and **credibility of the information** (1 confirmed by other sources …
5 improbable, 6 cannot be judged) — the Admiralty / NATO system [Admiralty code; Capet & Delavallade 2014, cited].
The dataset already has the same two axes: `source_confidence` (the source) and `label_confidence` (whether the
row's label follows from what the source says). Both scales have an explicit "cannot be judged" level; the
dataset should too, instead of leaving the cell empty (11 Model A rows have no `confidence`).

### 14.2 Academic sources (book, Model A)

- **Evidence-based software engineering** asks to rate studies by their design before using them
  [Kitchenham, Dybå & Jørgensen 2004, cited]. **GRADE** starts randomised evidence at high and observational
  evidence at low, then lowers it for study limitations, inconsistency, indirectness, imprecision and reporting bias,
  and raises it for large effects or a dose-response [Guyatt et al. 2008, cited].
- **Rigor and relevance** scores an SE evaluation on how well context, study design and validity are described, and
  on how realistic its subjects, scale and setting are [Ivarsson & Gorschek 2011, cited].
- Applied to the data: 99 of 120 Model A rows come from the book itself (FSA1_2020) and are skipped so the book
  counts once; the other 21 come from Alrazgan et al. 2025, Table 4, which the rows themselves mark as a
  *secondary reproduction* of Wang & Yang 2012. In Admiralty terms that is second-hand information; under GRADE
  it is indirect. It is the main reason to keep Model A EXTRACTED at m = 2 and not higher until the original is read.

### 14.3 Practitioner sources (practice cases, guidelines)

- **Multivocal literature reviews** grade grey literature with a checklist of 20 yes/no questions in 8 groups:
  authority of the producer, methodology, objectivity, date, position w.r.t. related sources, novelty, impact and
  outlet type; the score is the share of "yes", and the outlet type has three tiers: 1st tier (books, magazines,
  theses, government reports, white papers) = 1, 2nd tier (news, presentations, videos, Q/A sites, wikis) = 0.5,
  3rd tier (blogs, emails, tweets) = 0 [Garousi, Felderer & Mäntylä 2019, cited].
- **Practitioner blog posts**: 43 SE researchers valued reasoning, clarity, reported empirical data and the reported
  data-collection method most [Williams & Rainer 2019, cited]; a follow-up checklist adds author (reputation,
  affiliation, bias, experience), content (impartiality, context, data) and medium questions, with no scoring scheme
  [Rainer & Williams, arXiv 2103.01845, cited].
- Applied to the data: 13 of 19 practice cases rest on a first-party engineering blog (alone or with a talk or news
  report). Garousi's outlet tier would score all of them 0, but for "what happened when company X changed style" the
  company's own engineering blog is the *primary* source. So the outlet tier should not be used alone for cases;
  the authority, methodology and objectivity questions (does the post report numbers, a method, limits; does the
  company sell the technology it praises) separate them better. Two cases are already marked secondary
  (PC01 via DevClass / The New Stack; one via an InfoQ report of a talk).

### 14.4 Estimating reliability from the data itself

When several sources rate the same cells, their reliability can be estimated instead of declared: Dawid & Skene
estimate each rater's error rates without knowing the truth, with EM [Dawid & Skene 1979, cited]; truth-discovery
methods alternate between "sources that agree with the consensus more often get a higher weight" and "the consensus
weighted by source reliability" [Li et al. 2015 survey, cited]. BRS itself discounts a rating by the reputation of
its giver (§2.5) [Jøsang & Ismail 2002, cited]. The stage's `sourceAgreement` (Kendall τ between sources, §9) is a
first, coarse signal of this kind. The dataset is too small for EM today (21 non-book paper rows, 19 cases, 18
guidelines); this is the route once the S2 data grows.

### 14.5 Proposal (not implemented)

Replace the hand-set high / medium / low by scores derived from recorded answers, keeping the formula of §4:

```text
m = m_type × r_source × c_info × sim
r_source ∈ [0, 1]  share of "yes" on a fixed checklist: Garousi's 20 questions for cases and guidelines
                   (outlet tier excluded for first-party case reports), Ivarsson–Gorschek rigor for papers
c_info   ∈ {1, 0.6, 0.3, 0}  primary and corroborated / primary only / second-hand / cannot be judged
```

Validate it the way the sources do: two people answer the checklist for every row independently, report Cohen's κ
per question, and run `eval/style-m-sweep.ts` to show which choices move. Deciding this changes E1 and is the
architect's call.

---

### Retrospective source-strength calibration and D3 provenance

Run `pnpm tsx eval/style-source-calibration.ts knowledge/style-selection`. All 16 systems share the
same leakage control (15 of 35 practice cases retained). Each fold chooses the setting with the most
exact L1 top-three hits among the other 15 labels. Ties use the declared iteration order, default first.
Each column scales Model A, guideline and case evidence together. Book mass varies independently.
All other settings use live defaults. These are full-cohort counts for interpreting the grid.

| Book mass | Non-book ×0 | ×1 | ×2 |
|---:|---:|---:|---:|
| 0.5 | 7 | 6 | 3 |
| 1 | 7 | 6 | 6 |
| 2 | 6 | 6 | 6 |
| 4 | 6 | 6 | 6 |
| 8 | 6 | 6 | 6 |

The best descriptive result is 7/16 at two settings. Fold selection picked book 0.5 with non-book
sources disabled in 15 folds and the default in the Monzo fold. Held-out retrieval was 6/16, equal
to the fixed default. These labels were previously inspected, and system selection reflects public
documentation. The sweep gives a sensitivity estimate conditional on this cohort.

Coverage on the live dataset is 120 Model A rows (99 reproduce the book, 21 secondary extractions,
11 empty confidence cells), 35 practice cases (13 high, 20 medium and 2 low source confidence),
and 18 guidelines (8 high, 10 medium). These are existing metadata grades. The separate pilot
has seven prefilled source-quality questions per row and four source groups. Fourteen rows share
one publication. Independent walkthroughs of those questions and corroboration of the reported
outcomes are still required to claim reviewer agreement on source quality.

The original report §4.3 and its screened ledger identify PC-P01–PC-P17. The prefill records
12 ongoing, four positive and one unknown outcome, with zero human verifications. The two blind
LLM forms on PC01–PC19 cannot adjudicate these cases. The official roster, four source locators
and a reproducible blank sheet are now available. [Pilot register](../knowledge/style-selection/05_validation/d3_pilot/README.md)

## 15. Sources for §13 and §14

How far each was read is given in brackets. Nothing here was read as a peer review of this design.

- A. Jøsang and R. Ismail, "The Beta Reputation System", *Proc. 15th Bled Electronic Commerce Conference*, 2002.
  [§2.1–2.7 read through a text extraction; the equations did not extract, the (r+1)/(r+s+2) form is also in the
  report, §2.4.2]
- A. Jøsang, "Subjective Logic" tutorial, UAI 2016 (slides 14 and 24: W = 2, α = r + W·a). The book is
  A. Jøsang, *Subjective Logic*, Springer, 2016 (not read). [slides read]
- S. Morita, P. F. Thall, P. Müller, "Determining the effective sample size of a parametric prior",
  *Biometrics* 64(2):595–602, 2008. [introduction read]
- J. G. Ibrahim and M.-H. Chen, "Power prior distributions for regression models", *Statistical Science*
  15(1):46–60, 2000 [not opened: publisher page blocked; cited through Ibrahim et al. 2015]; J. G. Ibrahim, M.-H.
  Chen, Y. Gwon, F. Chen, "The power prior: theory and applications", *Statistics in Medicine*, 2015 (PMC4626399).
  [definition and interpretation of a0 read]
- B. Kitchenham, T. Dybå, M. Jørgensen, "Evidence-based software engineering", *Proc. ICSE 2004*, pp. 273–281.
  [bibliographic record only]
- G. H. Guyatt et al., "GRADE: an emerging consensus on rating quality of evidence and strength of
  recommendations", *BMJ* 336(7650):924–926, 2008. [article read]
- M. Ivarsson and T. Gorschek, "A method for evaluating rigor and industrial relevance of technology evaluations",
  *Empirical Software Engineering* 16(3):365–395, 2011. [bibliographic record only]
- V. Garousi, M. Felderer, M. V. Mäntylä, "Guidelines for including grey literature and conducting multivocal
  literature reviews in software engineering", *Information and Software Technology*, 2019 (arXiv 1707.02553).
  [Table 7 and its scoring read in the arXiv version]
- A. Williams and A. Rainer, "How do empirical software engineering researchers assess the credibility of
  practitioner-generated blog posts?", *Proc. EASE 2019*, pp. 211–220. [abstract]
- A. Rainer and A. Williams, "Practitioner-generated blog posts as evidence for software engineering research:
  attitudinal survey and preliminary checklist", arXiv 2103.01845. [criteria and checklist read]
- Admiralty code (Wikipedia, citing UK JWP 2-00 and US FM 2-22) [read]; P. Capet and T. Delavallade (eds.),
  *Information Evaluation*, ISTE / Wiley, 2014 [table of contents only].
- A. P. Dawid and A. M. Skene, "Maximum likelihood estimation of observer error-rates using the EM algorithm",
  *Journal of the Royal Statistical Society, Series C* 28(1):20–28, 1979. [abstract]
- Y. Li, J. Gao, C. Meng, Q. Li, L. Su, B. Zhao, W. Fan, J. Han, "A survey on truth discovery", arXiv 1505.02463.
  [introduction read]

Searched but not opened: dblp (blocked), PubMed landing page (blocked), Project Euclid (blocked). The Consensus
search tool hit its rate limit after one query. No claim above rests on a source that did not open.
