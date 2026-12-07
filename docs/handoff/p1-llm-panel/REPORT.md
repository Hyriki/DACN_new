# P1 · independent LLM panel on the frozen 4.6 inputs

Data commit `64e56c5a2c5df6aa232e77b8d64f9a7267d2e042`. Each of the two LLM judges returned 196 P1 judgements and 76 D3 judgements. P1 exact agreement was **152/196 (77.6%)** across the mixed tasks. D3 exact agreement was **67/76 (88.2%)** across four fields for each of 19 historical candidates. The [row-level queue](disagreements.csv) contains 44 P1 and 9 D3 disagreements with evidence from both judges.

## Agreement by task

Raw agreement compares complete labels; in rows containing sets, a different spelling or any extra member counts as a mismatch. Sample sizes of three and seven are given separately. Inspect the numerators and evidence before interpreting κ. Each C cell enters the pooled exact count once.

| Population / judgement | Exact / compared | Raw agreement | Cohen’s κ | Weighting |
|---|---|---|---|---|
| original/level_1 | 13/16 | 81.2% | 0.789 | nominal |
| original/level_2 | 10/16 | 62.5% | 0.549 | nominal |
| original/drivers | 2/16 | 12.5% | 0.104 | nominal |
| original/C | 59/63 | 93.7% | 0.868 | linear_weighted |
| original/C-applicability | 70/72 | 97.2% | 0.860 | nominal |
| original/A | 34/36 | 94.4% | 0.912 | linear_weighted |
| historical7/parent | 6/7 | 85.7% | 0.767 | nominal |
| historical7/boundary | 4/7 | 57.1% | 0.192 | nominal |
| historical7/child_styles | 6/7 | 85.7% | 0.829 | nominal |
| historical7/child_drivers | 2/7 | 28.6% | 0.255 | nominal |
| composite3/parent | 3/3 | 100.0% | 1.000 | nominal |
| composite3/boundary | 3/3 | 100.0% | undefined | nominal |
| composite3/child_styles | 3/3 | 100.0% | 1.000 | nominal |
| composite3/child_drivers | 0/3 | 0.0% | -0.125 | nominal |
| historical19/style_from | 17/19 | 89.5% | 0.862 | nominal |
| historical19/style_to | 19/19 | 100.0% | 1.000 | nominal |
| historical19/label_confidence | 16/19 | 84.2% | 0.694 | nominal |
| historical19/outcome | 15/19 | 78.9% | 0.582 | nominal |

## Three compatibility decisions

Grades are the original submissions before discussion. Compare a C cell in the stated upper-to-lower direction. The frozen project column is a design decision.

| Scope | Relation | Project v4 | Judge A | Judge B |
|---|---|---|---|---|
| Supabase Realtime | C(service_based, event_driven) | risky | fits_naturally | fits_naturally |
| Prime Video VQA before 2023 | A(microservices, orchestration_soa) | risky | extra_effort | extra_effort |
| Peer partitioning in one scope | A(layered, modular_monolith) | fits_naturally | fits_naturally | fits_naturally |

**C(service_based, event_driven)**

- Judge A — Giả định lồng trong một đơn vị của style thứ nhất. Bên trong service, một dispatcher phát event InvoiceIssued tới handler xây projection và handler audit, không để consumer ngoài sở hữu transaction của service. Suy luận theo Abd-Allah, bảng 6, 8 (trigger, connector, phân bố), đối chiếu Supabase Architecture, The Stack và Everything works in isolation và Event Collaboration, Solution và Considerations, truy cập 07/12/2026: https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures ; https://supabase.com/docs/guides/getting-started/architecture ; https://developer.confluent.io/patterns/compositional-patterns/event-collaboration/
- Judge B — Phán đoán lý thuyết C (event_driven nằm trong một đơn vị của service_based). Các handler trong một dịch vụ kho có thể lắng nghe sự kiện tồn kho thay đổi thay vì liên kết trực tiếp mọi chức năng. Đối chiếu 07-12-2026: Abd-Allah, bảng 6/8, giả định về connector, phân bố và quyền điều khiển, https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures; OpenStack, Logical architecture, https://docs.openstack.org/install-guide/get-started-logical-architecture.html; Wix, Consume and Project, https://medium.com/wix-engineering/6-event-driven-architecture-patterns-part-1-93758b253f47. Các nguồn mô tả cơ chế, mức là suy luận của người chấm.

**A(microservices, orchestration_soa)**

- Judge A — Giả định hai quy tắc cùng cấp trong một hệ thống. Coordinator gọi service độc lập theo workflow được. Phải version các command, lưu tiến độ, compensation và tránh buộc tất cả domain thay đổi theo một workflow trung tâm. Suy luận theo Abd-Allah, bảng 6, 8 (trigger, connector, phân bố), đối chiếu Azure Architecture Styles, Microservices và Temporal Architecture, The Temporal Server và Workers, truy cập 07/12/2026: https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures ; https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles ; https://docs.temporal.io/encyclopedia/architecture/temporal-architecture
- Judge B — Phán đoán lý thuyết A (microservices và orchestration_soa cùng cấp). Coordinator có thể gọi các microservice sở hữu dữ liệu riêng, nhưng cần hợp đồng tương thích, timeout và bù trừ để workflow không buộc phát hành đồng loạt. Đối chiếu 07-12-2026: Abd-Allah, bảng 6/8, giả định về connector, phân bố và quyền điều khiển, https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures; Fowler, independently deployable services, https://www.martinfowler.com/microservices/; Saga implementation: Orchestration, https://learn.microsoft.com/en-us/azure/architecture/patterns/saga. Các nguồn mô tả cơ chế, mức là suy luận của người chấm.

**A(layered, modular_monolith)**

- Judge A — Giả định hai quy tắc cùng cấp trong một hệ thống. Một binary có thể có lớp API → domain → persistence và ranh giới module theo chức năng. Chặn import tới nội bộ module khác giúp giữ đồng thời hai quy tắc. Suy luận theo Abd-Allah, bảng 6, 8 (trigger, connector, phân bố), đối chiếu N-tier, chiều gọi giữa các tầng và Shopify, Isolating Dependencies, truy cập 07/12/2026: https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures ; https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles ; https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity
- Judge B — Phán đoán lý thuyết A (layered và modular_monolith cùng cấp). Một ứng dụng triển khai duy nhất có thể quy định cả module nghiệp vụ lẫn chiều phụ thuộc giữa các loại lớp trong các module bằng API. Đối chiếu 07-12-2026: Abd-Allah, bảng 6/8, giả định về connector, phân bố và quyền điều khiển, https://www.academia.edu/6568642/Composing_Heterogeneous_Software_Architectures; N-tier, https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/; Shopify, Choosing a modular monolith, https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity. Các nguồn mô tả cơ chế, mức là suy luận của người chấm.

The blank compatibility questions asked for general cell grades. The system or subsystem in the table identifies the project’s review context. A generic pair rationale by a judge cannot by itself confirm the concrete deployment in that system. The reviewers’ source limits and assumptions are recorded in their individual method notes.

### Each judge against the v4 rules

| Comparison | Exact / compared | Raw agreement | Cohen’s κ | Weighting |
|---|---|---|---|---|
| judge_a / C-applicability | 41/72 | 56.9% | 0.054 | nominal |
| judge_a / C | 17/37 | 45.9% | 0.358 | linear_weighted |
| judge_a / A | 8/36 | 22.2% | 0.082 | linear_weighted |
| judge_b / C-applicability | 39/72 | 54.2% | 0.000 | nominal |
| judge_b / C | 17/35 | 48.6% | 0.280 | linear_weighted |
| judge_b / A | 8/36 | 22.2% | 0.079 | linear_weighted |

Both judges agreed on a grade different from v4 in 26/36 A cells and in 45/72 C cells when applicability is included as a possible C answer. Match counts for A were 34/36 between judges and 8/36 between each judge and the project. For Supabase the judges reasoned about dispatch inside one service; the project's D1 asks whether the child splits a deployment unit. For Prime Video both judges identified concrete integration costs for the orchestrator. Release boundaries, control ownership and the partition axis are the three decisions to examine with a human reviewer.

## Scoped child style sets

The comparison uses the returned child_styles label for the named scope. The frozen target is shown as a third reading. These are architecture labels, distinct from the engine’s top-three retrieval result.

| System | Cohort | Frozen target | Judge A | Judge B |
|---|---|---|---|---|
| Uber DOMA | historical7 | microkernel | microkernel | microkernel |
| Monzo | historical7 | layered | layered | layered |
| The New York Times | historical7 | pipeline | pipeline | pipeline |
| LinkedIn | historical7 | pipeline | event_driven | none |
| Netflix Keystone | historical7 | pipeline | pipeline | pipeline |
| Supabase | historical7 | event_driven | event_driven+microkernel | event_driven+microkernel |
| Sentry Snuba | historical7 | pipeline | microkernel+pipeline | microkernel+pipeline |
| OpenTelemetry Astronomy Shop | composite3 | microkernel+pipeline | microkernel+pipeline | microkernel+pipeline |
| Kubernetes scheduling control loop | composite3 | microkernel+pipeline | microkernel+pipeline | microkernel+pipeline |
| OpenStack Identity | composite3 | layered+microkernel | layered+microkernel | layered+microkernel |

Snuba and Supabase each received an additional child-style label from both judges relative to the frozen singleton target. LinkedIn is the historical case where the scoped child readings diverge. On the three composite cases, both judges recovered the frozen child style sets, while their exact child-driver sets differed on all three. Keep the frozen targets when reporting the existing retrieval experiment and use the annotated rows to examine assumptions about scope and vocabulary.

## D3 follow-up

The [integrated three-way audit](d3-project-comparison.csv) also records 21 fields where A and B
agree on a label different from the frozen project record. These include seven destination styles.
The [evaluation](../../style-selection-formulas.md#blind-p1-panel-and-d3-candidate-review) gives
the counts by field alongside the nine A/B disagreements.

PC01–PC19 are the 19 candidates present in the initial import. The panel packet lacked the original roster. The recovered [pilot ledger](../../../knowledge/style-selection/05_validation/d3_pilot/README.md) identifies a separate population, PC-P01–PC-P17. Both LLM reviews are recorded on all 19. Scope, transition year, outcome and source sufficiency require a separate human decision.

| Field | IDs with differing labels |
| --- | --- |
| style_from | PC16, PC18 |
| style_to | — |
| label_confidence | PC05, PC09, PC12 |
| outcome | PC03, PC06, PC09, PC19 |

## Evidence files

- [Procedure, blinding and replay](PROTOCOL.md)
- [Judge A P1](judge-a/p1.csv), [D3](judge-a/d3.csv), [method](judge-a/method.md)
- [Judge B P1](judge-b/p1.csv), [D3](judge-b/d3.csv), [method](judge-b/method.md)
- [P1 agreement](p1-agreement.json), [D3 agreement](d3-agreement.json), [judge–rule agreement](rule-agreement.json), [all graded C/A cells](rule-comparison.csv)
- [All disagreements for adjudication](disagreements.csv), [input and submission digests](sha256.txt)

These reviews share a model configuration, task wording and curated sources. They measure repeatability within this setup. Human–human agreement, an official 17-case D3 statistic and changes to v4 require separate evidence.
