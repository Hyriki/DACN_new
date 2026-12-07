# D3 pilot population and verification record

The original stage deliverable, `Architecture_style_proposal/final/report.md` §4.3, lists two
populations. PC01–PC19 are the original practice cases. The pilot extension is PC-P01–PC-P17.
Its two CSVs under `final/datasets/03_practices/pilot/` matched the supplied ZIP byte for byte.
Their original SHA-256 digests, before any checkout line-ending conversion, are
`2bbd09dddb4358174dfb60b353a59a824496f07f2b3886e0d526b95f66610f45` (cases) and
`69ddc0516440a9f22e7aecd422898c7e5f0d0c71c82632695ee87aebc1ba6a3e` (screening log).
Four full-text inclusions in the screening log yield 17 case records. Every row identifies an LLM
prefill and records human verification as pending. These files live outside the engine's practice-case input.

| ID | Source locator | Review question |
|---|---|---|
| PC-P01 | LinkedIn Voyager-API, “Solution” and “Impact” | The endpoint partitions run copies of one application. Distinguish deployment topology from splitting code into services. [Engineering account](https://www.linkedin.com/blog/engineering/scalability/improving-resiliency-and-stability-of-a-large-scale-api) |
| PC-P02 | Ridecell dispatch platform | The consolidation coincided with algorithm, data-access and caching changes. Attribute the reported improvement at the scope supported by the authors. [Engineering account](https://ridecell.com/blog/from-microservices-to-modular-monolith/) |
| PC-P03 | Stranner et al., dealership management system, pp. 498–505 | Distinguish the migration in progress from measured effects on the extracted components. [ENASE paper](https://www.scitepress.org/PublishedPapers/2020/95646/95646.pdf) |
| PC-P04–PC-P17 | Fritzsch et al., cases S1–S14 in order, §IV and Table II | Fourteen systems share one interview study and ten companies. Check the individual case and migration status. S9 in particular distinguishes event-based interaction from the target service decomposition. [Study](https://arxiv.org/pdf/1906.04702) |

Give each human reviewer only the [blank pilot form](../../../../docs/handoff/d3-pilot-blind.csv),
the source pages and the vocabulary below. Keep prefilled rows separate until returns are frozen.
The form records source and destination styles, label confidence and outcome for each case.
Use the project style IDs or `monolith_unspecified`, `unspecified`, `n/a` for the two style fields.
Confidence is low, medium or high. For outcome use positive, negative, mixed, claimed, not_extracted,
ongoing or unknown. Record the section/page, time, system boundary and supporting observation in evidence.
Preserve both returns. Record the reviewer, date, source locator and rationale for each human decision.

```sh
python eval/style-panel.py pilot-prepare new-blank.csv
python eval/style-panel.py pilot-score reviewer-a.csv reviewer-b.csv
```

The two historical LLM forms contain zero pilot IDs. Historical agreement stays attached to those forms.
Human adjudication covers the source claims and possible confounders as well as the four scored labels.
