# Architecture style selection: the formulas in plain words

This file explains each number that `pnpm style` prints: where it comes from, why it is computed that way, and how to
read it. All examples come from the **worked example in §5 of the report** (4 quanta: Catalog/Search, Order/Payment,
Notification, Reporting/ETL). To check them yourself:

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
S0  Ask the architect: what matters?              → weights
S1  Remove styles that cannot be used             → candidate list
S2  Coarse filter with the book's star table      → remaining candidates
S3  Score L1, keep the top 3                      → U_L1
L2  For each top-3 L1, pick a style per quantum   → Final
    Combine into a bundle                         → B
L2-V The architect reviews each L1 × L2 pair      → may change the result
     The architect decides                        → APPROVED / REJECTED
```

One thing to keep in mind from the start: **no step uses an LLM**. Every number comes from sourced data (the book,
papers, case studies) and from what the architect declares.

---

## 1. S0: turning "what matters" into numbers

The architect does not have to set weights like "scalability 0.35". They only say **H / M / L** (high, medium, low),
and the stage converts that into weights with **ROC (Rank-Order Centroid)**.

**Formula:** for n items ranked by importance, item i gets

```text
w_i = (1/n) · (1/i + 1/(i+1) + … + 1/n)
```

**Example:** 3 characteristics, ranked H > M > L.

| Rank | Computation | Weight |
|---|---|---|
| 1 (H) | (1 + 1/2 + 1/3) / 3 | **0.611** |
| 2 (M) | (1/2 + 1/3) / 3 | **0.278** |
| 3 (L) | (1/3) / 3 | **0.111** |

The sum is always 1.

**Why not equal shares, or 3-2-1?** ROC is the "most reasonable guess" when only the order is known, not the gaps.
Item 1 gets clearly more, which matches the intuition that "the most important thing really matters" (Barron &
Barrett 1996).

**Two items with the same rank** (for example two M) share the weight of their two ranks equally.

**Three special cases:**
- If the input already has a `weight` for **every** characteristic, it is used as is (normalised to sum 1). The worked
  example does this: system = scalability 0.35, evolutionary 0.25, fault_tolerance 0.20, overall_cost 0.20.
- If some items have neither a weight nor an importance, the weights are equal, with the warning
  `STEP12-WEIGHTS-EQUAL`.
- If **every item is H**, the stage warns `STEP12-ALL-HIGH`: "everything matters" means nothing can be told apart.

A quantum with no characteristics left is marked `INSUFFICIENT_EVIDENCE` and gets no L2 suggestion. The stage does not
guess for it.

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

**Real example: event_driven in the worked example**

| Characteristic | Weight | score | Sources | Contribution |
|---|---|---|---|---|
| scalability | 0.35 | 0.754 | book 5★ + case PC12 | 0.264 |
| evolutionary | 0.25 | 0.762 | book 5★ + cases PC12, PC16 | 0.190 |
| fault_tolerance | 0.20 | 0.750 | book 5★ | 0.150 |
| overall_cost | 0.20 | 0.500 | book 3★ | 0.100 |
| **U_char** | | | | **0.704** |

Compare **microservices**: the book rates its overall_cost 1★, and 4 case studies complain about cost (PC01: Amazon
Prime Video moved back to a monolith and cut cost by over 90%…). Its overall_cost score drops to 0.242, which pulls
the whole sum down to U_char = 0.614.

### 4.3 N: "how much evidence we are relying on"

```text
N(style) = Σ weight × (total weight m of the evidence)
```

With the book alone N is exactly 2. N < 2 means most of the weight falls on characteristics with almost no evidence.
The stage then raises `LOW_EVIDENCE`: "this score is mostly a guess, do not trust it too much".

Every U score is shown with its N.

---

## 5. Structural fit: does the style suit how the quanta are connected?

Characteristics are not enough. Two systems may both need scalability, but if one makes only synchronous calls and the
other only sends events, the same style cannot suit both. So the stage measures **3 signals** from the structure,
counting only relations that **cross a quantum boundary**:

| Signal | What it measures | Worked example |
|---|---|---|
| async_share | Share of edges between quanta that are asynchronous (UNKNOWN edges ignored) | 4/5 = 0.8 (n = 5) |
| shared_store_share | Share of stores used by several quanta | 1/3 (n = 3) |
| crossing_atomic_share | Share of "must be one transaction" links whose two ends are in different quanta | 0/2 = 0 (n = 2) |

Each style has a **direction** for each signal (`structural_fit_directions.csv`):
- **+1:** a high value is good. For example event_driven likes async.
- **−1:** a high value hurts. For example microservices dislikes a shared database.
- **0:** does not care.

```text
f  = v (if +1),  1 − v (if −1),  0.5 (if 0)
f' = (n·f + 1) / (n + 2)        ← again "2 virtual votes", each edge/store/link is one vote
SF = mean of the f'
```

**Example: event_driven** (all 3 signals have data)

| Signal | Direction | f | f' |
|---|---|---|---|
| async 0.8, n = 5 | +1 | 0.8 | (4 + 1)/7 = **0.714** |
| shared 1/3, n = 3 | 0 | 0.5 | (1.5 + 1)/5 = **0.5** |
| atomic 0, n = 2 | −1 | 1 | (2 + 1)/4 = **0.75** |
| **SF** | | | (0.714 + 0.5 + 0.75)/3 = **0.655** |

With nothing known about the structure, every style gets SF = 0.5 and the ranking does not change. With few edges a
signal is also pulled towards 0.5, so it cannot skew the result.

**Convention when a signal has no data.** The report does not cover this case, so the stage uses this convention. SF
**always averages all 3 signals**. A signal with no observations (no edge with a known mode, no store, or no
must-link) is recorded as n = 0, value = 0.5, and contributes f' = (0·f + 1)/(0 + 2) = 0.5 for every style. It stays
in the mean as a neutral part; **it is never dropped**.

Why not drop it? Take a system with 10 edges, all async, and no stores or must-links:

| | SF event_driven | SF service_based | Gap in U_L1 (× 0.2) |
|---|---|---|---|
| Drop the two empty signals | 11/12 = 0.917 | 1/12 = 0.083 | 0.167 |
| **Keep them, each empty signal at 0.5 (the convention)** | **0.639** | **0.361** | **0.056** |

Dropping them lets a single signal take all of SF's 20% and creates a gap larger than the usual U_char gap between
styles. Keeping them follows the same idea as the virtual votes: no data means neutral.

The code is in `structureSignals` (`step.ts`) and `structuralFit` (`rank.ts`), with a dedicated test for this case.

### The final L1 score

```text
U_L1 = 0.8 × U_char + 0.2 × SF
```

Characteristics count for 80%, structure for 20% (E7, η = 0.2).

- **event_driven:** 0.8 × 0.704 + 0.2 × 0.655 = **0.694**, rank 1.
- Full order: event_driven 0.694 > microservices 0.614 > space_based 0.581 > service_based 0.526.
  Top 3 = event_driven, microservices, space_based.

**The structure signals make a real difference.** Scenario B in the report changes the system to mostly synchronous
calls, shared stores and transactions spanning quanta. Then service_based (0.554) overtakes space_based (0.536) and
enters the top 3. That matches intuition: a synchronous system with a shared database suits service-based better.

`TOSS_UP`: if ranks 3 and 4 are less than 0.01 apart, it is a coin toss. The architect should look at both.

---

## 6. L2: choosing a style per quantum

For **each** L1 in the top 3, and for **each** quantum, every valid L2 style is scored.

### 6.1 Fit: does this style serve the quantum well?

Fit is like U_char but uses the **quantum's weights**, plus an **inheritance** rule:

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

### 6.2 C: do the two styles get along?

C (compatibility, 0.1 to 1) comes from `style_compatibility.csv`. The table is built on Abd-Allah's mismatch model
(1996). It asks questions such as "how does the system style call into the quantum, and can the style inside the
quantum take that kind of call?". Each conflict subtracts a penalty:

```text
C = max(0.1, 1 − sum of penalties)
```

| C | Level | Meaning |
|---|---|---|
| ≥ 0.85 | natural | fits naturally |
| ≥ 0.6 | conditional | works, but takes effort |
| ≥ 0.4 | weak | risky |
| < 0.4 | excluded | **removed outright** |

Example: orchestration_soa inside microservices has C = 0.15. It brings a central coordinator (ESB), which goes
against the spirit of microservices, so it is removed.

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
- B = 0.5 × 0.694 + 0.5 × 0.645 = **0.670**.

| Rank | L1 | U_L1 | Q | **B** | Coherence | Distinct L2 styles |
|---|---|---|---|---|---|---|
| 1 | event_driven | 0.694 | 0.645 | **0.670** | 0.838 | 4 |
| 2 | microservices | 0.614 | 0.647 | **0.631** | 0.875 | 4 |
| 3 | space_based | 0.581 | 0.633 | **0.607** | 0.738 | 4 |

- **Coherence:** the mean C of the chosen styles, i.e. how well the whole bundle fits together.
- **Distinct L2 styles:** the more there are, the more kinds of style the operations team must know, i.e. higher
  operating cost.
- **`SYNC_UNDER_EDA`:** L1 is event-driven but synchronous edges between quanta remain.

### Reading the numbers correctly

- **B = 0.67 does not mean "67% fit".** Beta scores are always pulled towards 0.5 when evidence is thin. What matters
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
| `weightSensitivity` | Raise or lower each weight by 10%: share of trials that keep the same top 3 | 1.0 (always kept) |
| `bundleOrderStability` | Try 27 settings π ∈ {0.15, 0.25, 0.4}, η ∈ {0, 0.2, 0.35}, μ ∈ {0.3, 0.5, 0.7}: share that keep the bundle order | 1.0 (always kept) |
| `sourceAgreement` | Kendall τ: when each source (book / Model A / practice) is used alone, do the rankings agree? 1 is full agreement, −1 opposite, null not enough data to compare | book ~ practice = 1 |

If a small change to a parameter flips the ranking, the architect should weigh the choice themselves instead of
trusting the stage.

---

## 10. Who sets each number

| Code | Who | Value | Used in |
|---|---|---|---|
| A1, A2 | architect | H/M/L, must-have | S0, S2 |
| A7 | architect | answers on review cards | L2-V |
| E1 | expert | source weight: book 2, Model A 2/1/3, case ≤ 0.5, guideline 0.5·conf | S3 |
| E2 | expert | virtual votes α = 1 | S3, SF |
| E3–E5 | expert | keep band 0.15, keep ≥ 5, advisory mode < 0.5 | S2 |
| E7 | expert | η = 0.2 (share of structure in U_L1) | S3 |
| E11 | expert | 5 inherited characteristics | L2 |
| E12 | expert | π = 0.25, so π_β = 0.125 | L2 |
| E14 | expert | μ = 0.5 | Bundle |
| E16, E17 | expert | mismatch penalties, thresholds 0.85/0.6/0.4 | C |
| E19 | expert | 1.0 / 0.7 / 0.45 / 0.1 for the 4 answers | L2-V |
| D2 | data-entry expert | modular_monolith star row (currently a **placeholder**) | S2, S3 |

To change a parameter, edit its row in `knowledge/style-selection/parameters.csv` and rerun; no code change is
needed. Update the description in `expert_parameters.csv` too: a test checks the two files agree.
Most E# values are **design choices**, not yet calibrated on real data. Report §6.3 lists them as future work.

---

## 11. Can the TS port be trusted?

The TypeScript port is compared with the report's original Python engine:

```bash
pnpm eval:style
```

Results on 60 randomly generated profiles (2–6 quanta):
- **60/60** profiles agree on every number to 1e-9.
- **696/696** L2 choices are the same.
- The §5 worked example and §3.4.2 scenario B give the numbers in the report.

The only difference is deliberate. With the book alone N should be exactly 2, but Python's float sum gives
1.9999999999999998 and wrongly raises `LOW_EVIDENCE`. The TS port compares thresholds with a 1e-9 margin, so it does
not.

---

## 12. Style combinations per level (ADR 0008)

Real systems rarely use one style per level: "microservices + event-driven" or "microkernel + layered" are common.
`pnpm style` therefore also prints **combination plans** (`combinations` in `output.json`), next to the bundles.

**Levels.** Level 1 is the system, level 2 each quantum, level 3 the inside of one deployment unit of that quantum.
At each level the stage picks a **combination of 1 to 3 styles** (E22 `combo_max_size`).

**Tiers.** A style is *distributed* if `style_features.csv` says `multiple_nodes` (service-based, event-driven,
space-based, orchestration SOA, microservices), otherwise *atomic* (layered, modular monolith, pipeline, microkernel).
One combination stays within one tier: an atomic style next to a distributed one describes the level below, so it
is chosen there. With more than one quantum, level 1 must be distributed.

**The loop.** If the chosen combination is distributed, the stage goes one level down and chooses again; if it is
atomic, it stops (`[atomic]`). The deepest level (E22 `combo_max_depth`, 3) takes atomic styles only, so the loop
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

A pair or a cross value below `c_min` makes the combination inadmissible. `ρ` (E22 `combo_size_penalty`, 0.02) keeps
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

**The orness α (E22 `combo_orness`).** The member scores are combined by an OWA operator (Yager 1988) with orness
α, the mix of max, mean and min whose orness is exactly α: `(2α − 1)·max + (2 − 2α)·mean` for α ≥ 0.5 and
`(1 − 2α)·min + 2α·mean` below. α = 1 (the default) is the max above. α is the one number that says how much a
combination is more than its best member, which the literature leaves open; it is to be calibrated on real systems.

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
| v4 tables (PR 4, commit 36b27eb), over the grid | 0.12–1.00 | 0.44–1.00 | 0.00–0.87 (baseline 0.54) |

With the v4 tables the result is **not** stable: α and ρ decide whether combinations appear at all (α 1 with ρ 0
gives 85–87 % mixed top plans, α 0.5 gives 0–2 %). π mostly moves the choices below level 1. The formula therefore cannot
be fixed by argument; α and ρ have to be calibrated against the combinations of documented systems (hit rate@3), and
the thesis must report that calibration and this table.

**Validation against documented systems** (`pnpm eval:combo-validate <knowledge dir>`, 07/12/2026, v4 tables of PR 4
at commit b4c9cfd). 16 systems with published architectures: styles per level coded by the compatibility work
(`04_compatibility/observed_systems.csv`), quality drivers coded from the same sources, with a quote each, before any
ranking was run (`05_validation/observed_drivers.csv`). Drivers get equal weights; the number of quanta is not coded,
so level 1 may be any one-tier combination. Level 2 is ranked under the observed level 1 (7 systems).

| α | ρ | hit@1 | hit@3 | mean rank | L2 hit@3 |
|---|---|---|---|---|---|
| 1 | 0 | 0.19 | 0.25 | 10.8 | 0.14 |
| 1 | 0.02 | 0.19 | 0.38 | 8.5 | 0.14 |
| 1 | 0.05 | 0.19 | 0.38 | 7.3 | 0.57 |
| 0.75 | 0.02 | 0.13 | 0.44 | 7.3 | 0.29 |
| 0.75 | 0.05 | 0.13 | 0.56 | 6.6 | 0.57 |
| 0.5 | 0.02 | 0.13 | 0.56 | 6.3 | 0.57 |

Practice cases about an observed system are dropped before scoring (matched by organization name: PC01–03, PC06–09,
PC12, PC14, PC16, PC17, PC19, and PC20–PC27 once PR 5 merges), so no system's own case votes for its answer; a second
run drops every practice case.

What this shows, and what it does not:
- Every setting finds the observed level-1 combination in the top 3 more often than chance: 4 to 9 of 16, in both
  runs, against about 0.08 per system (3 / admissible combinations); a one-sided binomial p of 0.03 for 4 hits and
  between 0.006 and 1e-6 for 5 to 9, under that chance rate.
- **It does not pick α.** The settings differ by 1 to 4 systems out of 16, and the order changes between the two
  evidence variants (own cases dropped; every practice case dropped). With 16
  systems, α and ρ stay design choices; α = 1 is kept because it is the only setting under which the stage can
  recommend a mix at all (see the bound above), not because it scored best.
- Misses are informative: Prime Video (rank 20), Supabase (27), NiFi (25) and Airflow (15). For NiFi and Airflow the
  drivers include scalability, so the score prefers distributed styles while the coding reads them as single-node.
- Limits: one coder for the styles and one for the drivers, both AI sessions of this project, coded from fetched
  fragments; equal weights; 16 systems chosen for having public documentation, not sampled. This is an in-project
  check, not an outside review.
