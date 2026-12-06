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

## 12. Why the source strength of the book is m = 2

This section answers "why m = 2?" for the Beta pooling of §4. Claims are tagged: **[proved]** is algebra on the
formula of §4, **[run]** is copied from `pnpm tsx eval/style-m-sweep.ts` on this commit, **[cited]** comes from a
source listed in §14 (with how far it was read), **[choice]** is a design choice that no source fixes.

### 12.1 What m means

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

### 12.2 What m does not do

- **Only ratios matter [proved].** Multiplying every m and α by the same k > 0 leaves every score unchanged, so
  "m = 2" has no meaning on its own. What it fixes is m_book relative to the prior (α) and to the other sources.
- **With the book alone, m_book cannot change any ranking [proved].** If every cell that a decision reads has only
  the book, each score is 0.5 + λ·(v − 0.5) with the same λ = m_book/(m_book + 2α) for every cell (§6.3). Then
  U_char = 0.5 + λ·(F − 0.5) with F the book fit of S2 (weights sum to 1); the inheritance max of §6.1 keeps the
  form because max of two increasing maps with the same λ is that map of the max; the penalty λ·π·(1 − C) is
  scaled by the same λ; and B is a mean of such terms. Every comparison is between two values of one increasing
  affine map, so the L1 order, every L2 choice and the bundle order are the same for any m_book > 0 and any α > 0.
  Two things break this: the structural fit term (η·SF is not scaled by λ, so a smaller m_book gives SF a larger
  relative say), and any non-book evidence. If SF is removed from U_L1, only the second remains.
- So **m_book matters only through its ratio to the non-book sources.** Today one book rating weighs as much as
  one EXTRACTED Model A row (2), less than a MEASURED one (3), and as much as 4 practice cases that match the scope
  perfectly with high confidence (4 × 0.5) or 4 high-confidence guidelines.

### 12.3 Why 2 is a reasonable value

1. **The book is as strong as the prior [choice].** With m_book = 2α the book-only uncertainty
   u = 2α/(2α + m_book) is 0.5 and λ = 0.5: the book removes half of what we do not know, and no single source can
   push a score outside [0.25, 0.75] (§4.1). With no calibration data, the midpoint is the least committal value.
2. **A single case cannot overturn the book, a handful can [choice].** Practice cases weigh at most 0.5, so it takes
   about four well-matched, well-documented migrations against the book's rating to move the score past neutral.
   That matches how the sources are used: the book rates styles in general, a case is one organisation's outcome.
3. **The ranking is stable around 2 [run].** On the §5 worked example (4 quanta, 12 L2 choices):

| Setting | L1 order | Bundle order | L2 choices that change |
|---|---|---|---|
| default (m_book 2, α 1) | ED 0.694 > MS 0.614 > SB 0.581 > SVC 0.526 | ED 0.670 > MS 0.631 > SB 0.607 | — |
| m_book 0.5 | same order (0.604 / 0.552 / 0.551 / 0.502) | same order | 3 (Q4 pipeline → layered under ED, MS, SB) |
| m_book 1 | same order | same order | 1 (Q4 under SB) |
| m_book 4 | same order | same order | 0 |
| m_book 8 | same order | same order | 0 |
| α 0.5 or 2 | same order | same order | 0 |
| all non-book m × 0 | same order | same order | 0 |
| all non-book m × 2 | same order | same order | 1 (Q4 under SB) |

   ED = event_driven, MS = microservices, SB = space_based, SVC = service_based. The only choices that move are Q4
   (Reporting/ETL), where pipeline beats layered by 0.006 under space_based at the default; they move when the
   non-book evidence gains weight relative to the book (m_book ≤ 1 or non-book × 2). At m_book = 0.5,
   microservices and space_based are 0.001 apart. The script fails if the default does not reproduce the
   worked example. **Not claimed:** this is one profile, chosen by the report, not a sample of real systems; it
   shows stability of this example, not that 2 is the best value.

### 12.4 How to replace the choice with a calibration

- **Elicit it as an equivalent sample size**: ask the expert panel "how many independent, well-documented projects
  would you need to see to be as convinced as by one star rating of the book?" Morita et al. use ESS exactly as "a
  readily interpretable index of a prior's informativeness".
- **Fit it on labelled cases** when a test set exists (E1 "how to calibrate": Hit@3): sweep m_book and the non-book
  scale, keep the value with the best leave-one-out Hit@3, and report the plateau, not a single point.
- **Estimate source reliability from agreement** once several sources rate the same cells (§13.4).

For the report: "m_book = 2 is an elicited equivalent sample size equal to the strength of the uniform prior
(W = 2); scores and rankings depend only on its ratio to the other sources; on the worked example the L1 and
bundle orders are unchanged for m_book ∈ [0.5, 8] and α ∈ [0.5, 2]."

---

## 13. How reliable is each source of the S2/S3 dataset

Today every non-book m is scaled by a three-level label: `CONF = { high: 1, medium: 0.6, low: 0.3 }`
(`evidence.ts`), filled in by hand per row. The literature below gives each label a defined meaning. Nothing in this
section is implemented; §13.5 is a proposal for the architect of the project to accept or reject.

### 13.1 Two separate questions: who said it, and is it true

Intelligence analysis rates every report on two independent scales: **reliability of the source** (A completely
reliable … E unreliable, F cannot be judged) and **credibility of the information** (1 confirmed by other sources …
5 improbable, 6 cannot be judged) — the Admiralty / NATO system [Admiralty code; Capet & Delavallade 2014, cited].
The dataset already has the same two axes: `source_confidence` (the source) and `label_confidence` (whether the
row's label follows from what the source says). Both scales have an explicit "cannot be judged" level; the
dataset should too, instead of leaving the cell empty (11 Model A rows have no `confidence`).

### 13.2 Academic sources (book, Model A)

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

### 13.3 Practitioner sources (practice cases, guidelines)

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

### 13.4 Estimating reliability from the data itself

When several sources rate the same cells, their reliability can be estimated instead of declared: Dawid & Skene
estimate each rater's error rates without knowing the truth, with EM [Dawid & Skene 1979, cited]; truth-discovery
methods alternate between "sources that agree with the consensus more often get a higher weight" and "the consensus
weighted by source reliability" [Li et al. 2015 survey, cited]. BRS itself discounts a rating by the reputation of
its giver (§2.5) [Jøsang & Ismail 2002, cited]. The stage's `sourceAgreement` (Kendall τ between sources, §9) is a
first, coarse signal of this kind. The dataset is too small for EM today (21 non-book paper rows, 19 cases, 18
guidelines); this is the route once the S2 data grows.

### 13.5 Proposal (not implemented)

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

## 14. Sources for §12 and §13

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
