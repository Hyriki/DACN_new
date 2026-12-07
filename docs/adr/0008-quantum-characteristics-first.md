# ADR 0008: Stage 4.5 counts and ranks by characteristics first

Status: Proposed · Date: 2026-12-07 · Amends ADR 0006 (points 1, 4 and 5)

## Context

ADR 0006 ported Quantum Studio as it was: the count starts from the LLM's proposals and is capped by SYNC, the solver ranks on five axes (`SYNC_FIRST`), and the characteristic labels are two of those axes. A quantum is the scope of one set of architecture characteristics (S69-SCOPE) and differing sets need separate quanta (S69-DIFFERING), so a partition that mixes two sets although nothing forces it could still lead, and the count never said how many quanta the characteristics ask for. Studio's count prompt moved to `QUANTUM-COUNT-CH4@3` (`quantum_characteristics.py`) for the same reason. PR #19 follows it and adds a ranking layer that Studio does not have.

## Decision

1. **Studio's solver stays as it is** (`analysis.feasible`, `frontier`, `ranked`, ids, `bestByCount`); the parity tests still hold for it and for the `@2` part of the count. Everything below is a layer on top.
2. **Count, characteristics first** (`count.ts`). Code counts the distinct non-empty characteristic sets (`quantaNeeded`) and how many of them SYNC lets be kept apart (`quantaReachable`); a SYNC cluster holding two sets is a conflict, raised as `STEP11-COUNT-RAISED`, never settled silently. The LLM's own `characteristicAnalysis` is compared with these facts. Options A/B/C always include the characteristic count and say so when SYNC blocks it. A component without characteristics adds no set and may join any quantum (Studio @3 counts the empty set; intentional difference).
3. **Revised ranking** (`costs.ts` `acceptability`, `solver.ts` `optimalOptions`). A partition is unacceptable when it cuts a SYNC dependency or joins, in one quantum, sets that nothing inside it couples (`AVOIDABLE_MIX`); each unit is taxed 1000. Cutting an `UNKNOWN` dependency is acceptable but taxed as if it were SYNC. Sets joined only by `UNKNOWN` dependencies kept inside the quantum are a note (`UNKNOWN_MIX`), not a fault: the count guard refuses an unknown mode as a basis for a split, and both must agree. The frontier is taken over acceptable partitions on the five axes plus the tax; the leader, its tie count, the LLM-agreement flag and the "step 6 leading partition" count option all come from this ranking. Unacceptable partitions are listed as rejected with their violations; every kept LLM partition stays visible in one list or the other. The partition call assigns whole SYNC clusters (`S1..Sn`) to quanta instead of components, so an LLM proposal cannot cut SYNC; no call is made when there is one cluster or a `KEEP_APART` pair lies inside one. The guard on a chosen partition warns on an avoidable mix and when an acceptable option exists.
4. **What is proven.** An acceptable partition never cuts SYNC, so it is a partition of the SYNC clusters; with at most 8 clusters all of them are enumerated and the result holds over every partition (`scope: ALL`). Otherwise the ranking covers only the pool the search kept plus the anchors, and says so (`FOUND_POOL`).
5. **Count options carry their acceptability.** An unacceptable option gives way to the best acceptable partition with the same k among the round's candidates and the anchors; when there is none it stays, after the acceptable options. The selection starts from the first option that is acceptable and passes the count guard, and `eval/pipeline-carry.ts` confirms that one.
6. **A third, optional LLM call, `surfaces`**, lists user interfaces and what each data store manages. Information for the reviewer only: it changes no cost and no candidate. An interface is `explicit` only when its evidence cites a requirement id; "could be its own quantum" is answered only when the modes of its calls are known.
7. **Characteristic ranking** (`pipeline/characteristic-ranking.ts`) orders step 6 characteristics by the priority of their NFR and constraint sources; a functional requirement is not a source.

## Consequences

- Report section 4.5 must describe the count and the acceptability rule; the numbers in README's evaluation (2026-12-05) were measured before this change and before the eval script stopped confirming option A unconditionally.
- Rounds recorded earlier keep their stored options; nothing recomputes them.
- Parity with Studio is no longer claimed for the count's characteristic part, the k=1 check on unlabelled components, or the ranking shown to the reviewer.
