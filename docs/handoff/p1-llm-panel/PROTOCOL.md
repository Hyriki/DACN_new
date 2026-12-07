# Independent LLM coding of the Stage 4.6 panel

The input revision is `64e56c5a2c5df6aa232e77b8d64f9a7267d2e042`. The December 2026 run used two separately instantiated Codex subagents with fresh conversation contexts. Both inherited the session's model configuration. Cross-provider replication and run-specific sampling seeds were unavailable. They worked in separate directories of a shared workspace. The independence measure was separate instructions and context, with a prohibition on opening the other judge’s materials or the project answers. Filesystem-level isolation was not used.

## Inputs and instructions

Each judge received the same three files in [forms](forms/) and an equivalent assignment. No grades, project labels, previous analysis, scorer, or historical outcome tables were provided. The primary evidence sources and focus named in the forms are common to both judges; shared sources and model family can induce correlated errors. The supplied list of sources and focus units was selected by the project. These are post-deployment, qualitative assessments.

The judge brief is reproduced below, with the private paths replaced by placeholders.

> Work independently. Read the coding guide and the two blank CSVs only as project inputs. Do not read other project paths, the repository, other conversations, model results, handoffs, or grading code. Use your own reasoning and external primary product documents or architecture literature. Browse the sources, record a section or mechanism, URL and scope, and document unverified material. Give a pair-specific rationale for every C/A cell. Complete all 196 and 76 items. Preserve metadata and use the rubric vocabulary. Write p1.csv, d3.csv and a method note into your own directory. Do not delegate or communicate with another judge.

## Scoring and replay

The coordinator compared the submitted labels only after collection. Set order is normalized. Driver wording otherwise remains as returned, so synonyms or an extra driver can change exact agreement for the whole item. The evidence columns are retained for qualitative review; the statistic compares labels only.

From the repository root in the updated handoff, use Python 3 from the standard library.

```sh
python -m unittest discover -s eval -p "test_style*.py" -v
python docs/handoff/p1-llm-panel/replay.py
```

The replay validates both inputs against the frozen revision and canonical panel metadata. It emits P1 and D3 agreement JSON, a CSV of all judge disagreements with both rationales, all 108 C/A grades alongside v4, and separate judge–rule agreement JSON. Each C comparison reports applicability over 72 nonidentity directed cells, then graded agreement only for the jointly applicable subset. A covers the 36 nonidentity unordered pairs. A and applicable C use linear-weighted Cohen's κ. Other groups use nominal κ. A null value denotes an undefined statistic. Pooled raw match counts count a C cell once and do not combine κ across heterogeneous tasks.

Use the raw submissions to resolve disputed evidence. Keep labels from this exercise identifiable as LLM judgements. D3 covers four judgements per case on PC01–PC19. The subsequent [source recovery](../../../knowledge/style-selection/05_validation/d3_pilot/README.md) establishes PC-P01–PC-P17 as a distinct cohort. Human verification remains open.

The integrated replay checks the nine input and submission digests and also emits
[the D3 project comparison](d3-project-comparison.csv). It joins the two returns by case ID and field
to the frozen source style, destination style, confidence and outcome in `practice_cases.csv`.
The table distinguishes three-way matches, shared departures from the project label and split judgements.
