"""Parity fixtures for the TypeScript port of the Quantum Studio core.

Runs the Python implementation (quantum-src @ 30f8f19) with every LLM call replaced by a recorded
answer (the answers the Python test-suite feeds its fake Ollama) and writes one JSON file per case.

Usage (from the scratchpad):
    ./venv/bin/python quantum-parity/make_parity.py quantum-src quantum-parity/cases

Volatile fields (uuid ids, timestamps, elapsed seconds) are replaced by "<volatile>".
"""
from __future__ import annotations

import json
import sys
import time
from copy import deepcopy
from pathlib import Path

SRC = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]).resolve()
sys.path.insert(0, str(SRC))

from eqcr import quantum_count as qc  # noqa: E402
from eqcr import studio_quantum_llm  # noqa: E402
from eqcr.dacn_bridge import optimizer_summary  # noqa: E402
from eqcr.dacn_handoff import parse_dacn_handoff  # noqa: E402
from eqcr.dacn_llm_assist import build_request as assist_request, edge_key, validate as assist_validate  # noqa: E402
from eqcr.pipeline import _partitions  # noqa: E402
from eqcr.quantum_example import ticket_example  # noqa: E402
from eqcr.quantum_tradeoff import (Architecture, Preferences, _evaluate, analyze, component_profiles,  # noqa: E402
                                   explain_candidate, hard_constraints, ranking_key)
from eqcr.studio_conflicts import conflict_witnesses, minimal_repairs  # noqa: E402
from eqcr.studio_hybrid import combine, options as hybrid_options, tied_with_leader  # noqa: E402
from eqcr.studio_oracles import oracle_ticket_cases, replay_architecture  # noqa: E402
from eqcr.studio_uncertainty import score_bounds  # noqa: E402

FIXTURE = SRC / "tests" / "fixtures" / "dacn_clinic_handoff.json"
RANKINGS = ("WEIGHTED", "SYNC_FIRST", "CHARACTERISTIC_FIRST")
VOLATILE = {"id", "recorded_at", "checked_at", "elapsed_seconds"}
NOT_SET = "Chưa xác nhận"


def scrub(value, keys=VOLATILE):
    if isinstance(value, dict):
        return {k: ("<volatile>" if k in keys else scrub(v, keys)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [scrub(v, keys) for v in value]
    return value


def write(name: str, document: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote", name)


def driver(d):
    return {"axis": d.axis, "subject": d.subject, "components": list(d.components), "quanta": list(d.quanta), "units": d.units}


def cand(arch, c, prefs, *, drivers=True):
    out = {"id": c.id, "groups": [list(g) for g in c.groups], "k": len(c.groups), "vector": list(c.vector), "score": c.score(prefs)}
    b = score_bounds(arch, c, prefs)
    out["score_bounds"] = {"lower": b.lower, "upper": b.upper, "unresolved_edges": b.unresolved_edges, "conditional_edges": b.conditional_edges}
    if drivers:
        out["drivers"] = [driver(d) for d in explain_candidate(arch, c)]
    return out


def constraints_dump(arch):
    return [{"kind": r.kind, "index": r.index, "components": list(r.components), "basis": r.basis,
             "protected": r.protected, "change_cost": r.change_cost} for r in hard_constraints(arch)]


def analysis_dump(arch: Architecture, prefs: Preferences) -> dict:
    """Exhaustive analysis (<=8 components): every feasible candidate, frontier, ranking per ranking mode."""
    per = {r: analyze(arch, prefs, ranking=r) for r in RANKINGS}
    base = per["WEIGHTED"]
    out = {
        "enumerated": base.enumerated,
        "feasible_count": len(base.feasible),
        "status": "OPTIMAL" if base.feasible else "INFEASIBLE",
        "feasible": [cand(arch, c, prefs) for c in base.feasible],
        "frontier_ids": [c.id for c in base.frontier],
        "ranked_ids": {r: [c.id for c in a.ranked] for r, a in per.items()},
        "profiles": component_profiles(arch),
        "hard_constraints": constraints_dump(arch),
    }
    if not base.feasible:
        out["conflict_witnesses"] = [
            {"separation": {"kind": w.separation.kind, "index": w.separation.index, "components": list(w.separation.components)},
             "path": [{"from": a, "to": b, "rule": {"kind": rule.kind, "index": rule.index, "components": list(rule.components)}}
                      for a, b, rule in w.path]}
            for w in conflict_witnesses(hard_constraints(arch))]
    # Witnesses are only meaningful when infeasible, but the function runs on any rule set.
    return out


def count_options_dump(arch, record, prefs, names, ranking, leader_count):
    opts = qc.three_options(arch, record, prefs, names, ranking, leader_count)
    return opts


def best_with_count_dump(arch, prefs, ranking="SYNC_FIRST"):
    out = []
    for k in range(1, len(arch.components) + 1):
        best, status = qc.best_with_count(arch, k, prefs, ranking)
        out.append({"k": k, "status": status, "best": cand(arch, best, prefs, drivers=False) if best else None})
    return out


def proposal(k, rule="S69-DEFINITION", ids=("E1",), why="x"):
    """Same helper as tests/test_quantum_count.py: a recorded LLM count proposal."""
    return {"quantum_count": k, "rationale": why, "criteria": [{"rule_id": rule, "assessment": "a", "evidence_ids": list(ids)},
                                                               {"rule_id": "S40-GRANULARITY", "assessment": "b", "evidence_ids": []}]}


def chain(size, asyncs=(), unknown=()):
    ids = [f"C{i}" for i in range(1, size + 1)]
    return Architecture.model_validate({"components": [{"id": item, "name": item} for item in ids], "interactions": [
        {"source": left, "target": right, "mode": "ASYNC" if index in asyncs else "UNKNOWN" if index in unknown else "SYNC"}
        for index, (left, right) in enumerate(zip(ids, ids[1:]))]})


# ------------------------------------------------------------------ DACN round flow (pure copy of dacn_flow_ui._apply_round)

def apply_round(arch: Architecture, handoff: dict, round_no: int, mapping: dict, modes: dict, quality: dict, hints: dict) -> tuple[Architecture, dict]:
    kinds = {item.id: item.kind for item in arch.requirements}
    data = arch.model_dump(mode="json")
    for requirement in data["requirements"]:
        requirement["component_ids"] = list(dict.fromkeys(mapping[requirement["id"]]))
    changed_modes = 0
    for index, edge in enumerate(data["interactions"]):
        if modes[index] != edge["mode"]:
            changed_modes += 1
            hint = hints["interactions"].get(edge_key(index))
            cited = f" (LLM gợi ý, căn cứ {', '.join(hint['evidence_ids'])})" if hint and hint["mode"] == modes[index] else ""
            edge["mode"] = modes[index]
            edge["basis"] = f"{edge['basis']} | Vòng {round_no}: reviewer chọn {modes[index]}{cited}."[-600:]
            if modes[index] != "SYNC":
                edge["local_transaction"] = False
    approved = 0
    for qid, (record, iso, comps, apply) in quality.items():
        if not apply:
            continue
        nfr = [s for s in map(str, record.get("sourceRequirementIds", [])) if kinds.get(s) == "NFR"]
        if iso == NOT_SET or not comps or not nfr:
            raise ValueError(f"{qid}: cần đặc tính ISO, component và một nguồn NFR")
        for requirement in data["requirements"]:
            if requirement["id"] in nfr:
                existing = next((a for a in requirement["quality_allocations"] if a["characteristic"] == iso), None)
                if existing:
                    existing["component_ids"] = list(dict.fromkeys([*existing["component_ids"], *comps]))
                else:
                    requirement["quality_allocations"].append({"characteristic": iso, "component_ids": comps, "source_quote": requirement["text"]})
        approved += 1
    changed = Architecture.model_validate(data)
    record = {"round": round_no, "decision": "APPROVED" if approved == len(quality) else "APPROVED_WITH_DEFERRED_ITEMS",
              "provenance": "HUMAN_DECISION", "changed_modes": changed_modes, "approved_quality_count": approved,
              "deferred_quality_count": len(quality) - approved,
              "llm_assist_used": bool(hints.get("mapping") or hints.get("interactions") or hints.get("quality"))}
    return changed, record


def form_defaults(arch, handoff, hints):
    """What the round form shows before the reviewer touches it (dacn_flow_ui._review_round)."""
    mapping = {r.id: (hints["mapping"][r.id]["component_ids"] if r.id in hints["mapping"] else r.component_ids) for r in arch.requirements}
    modes = {i: (hints["interactions"][edge_key(i)]["mode"] if edge_key(i) in hints["interactions"] else e.mode)
             for i, e in enumerate(arch.interactions)}
    iso_options = [NOT_SET, "Functional suitability", "Performance efficiency", "Compatibility", "Interaction capability",
                   "Reliability", "Security", "Maintainability", "Flexibility", "Safety"]
    names = {c.id for c in arch.components}
    nfr_ids = {r.id for r in arch.requirements if r.kind == "NFR"}
    quality = {}
    for record in handoff["quality_proposals"]:
        qid = str(record.get("id"))
        hint = hints["quality"].get(qid)
        iso = hint["iso"] if hint and hint["iso"] in iso_options else NOT_SET
        comps = hint["component_ids"] if hint and hint["component_ids"] else [c for c in record.get("componentIds", []) if c in names]
        complete = bool(hint and hint["iso"] in iso_options[1:] and hint["component_ids"]
                        and any(str(s) in nfr_ids for s in record.get("sourceRequirementIds", [])))
        quality[qid] = (record, iso, comps, complete)
    return mapping, modes, quality


RECORDED_ASSIST = {  # tests/test_dacn_round_flow.py::answer()
    "mapping": [{"requirement_id": "R3", "component_ids": ["C1", "C3"], "rationale": "p95 áp cho đặt lịch và tra cứu."}],
    "interactions": [{"edge": "E1", "mode": "SYNC", "evidence_ids": ["R4"], "rationale": "Phải kiểm tra quyền trước khi trả dữ liệu."},
                     {"edge": "E2", "mode": "ASYNC", "evidence_ids": [], "rationale": "Không rõ."}],
    "quality": [{"id": "CH2", "iso": "Performance efficiency", "component_ids": ["C1"], "rationale": "R3 là p95."}],
    "notes": "ok"}
RECORDED_PARTITION = {"candidates": [{"title": "Tách tra cứu", "groups": [["C1", "C2"], ["C3"]], "rationale": "C3 chỉ đọc dữ liệu (R4).",
                                      "tradeoff": "Thêm một lời gọi qua ranh giới.", "evidence_ids": ["R4"]}]}
RECORDED_COUNT = {"proposals": [
    {"quantum_count": 3, "rationale": "Hai bộ đặc tính khác nhau.", "criteria": [
        {"rule_id": "S69-DEFINITION", "assessment": "E1 là SYNC.", "evidence_ids": ["E1"]},
        {"rule_id": "S69-DIFFERING", "assessment": "C1 có Performance.", "evidence_ids": ["C1", "X9"]}]},
    {"quantum_count": 1, "rationale": "Một bộ đặc tính là đủ.", "criteria": [
        {"rule_id": "S69-SCOPE", "assessment": "Monolith đơn giản.", "evidence_ids": ["C1"]},
        {"rule_id": "S19-KEEP-SIMPLE", "assessment": "Giữ đơn giản.", "evidence_ids": []}]}]}


def llm_run(arch, payloads):
    """A partition run as studio_quantum_llm.propose_quanta would store it, from recorded candidate payloads."""
    proposals, seen = [], {}
    for stage, payload in enumerate(payloads, 1):
        identifier = f"LLM-{stage:02d}"
        issues = studio_quantum_llm.partition_issues(arch, payload)
        if not issues:
            groups = studio_quantum_llm.canonical_groups(arch, payload["groups"])
            if groups in seen:
                issues.append(f"Phân hoạch trùng {seen[groups]}; không dùng làm phương án khác.")
            else:
                seen[groups] = identifier
        proposals.append({"id": identifier, "payload": payload, "issues": issues, "stage": stage, "provenance": "LLM_PROPOSAL", "status": "REVIEW_REQUIRED"})
    run = {"id": "run-recorded", "model": "qwen3:4b", "status": "REVIEW_REQUIRED",
           "input_digest": studio_quantum_llm.architecture_digest(arch), "proposals": proposals}
    run["proposals_digest"] = studio_quantum_llm.digest(run["proposals"])
    return run


def hybrid_dump(arch, prefs, ranking, run):
    names = {c.id: c.name for c in arch.components}
    solver = analyze(arch, prefs, ranking=ranking)
    result = combine(arch, prefs, ranking, solver, run)
    leader = result.analysis.ranked[0]
    comparison = {"status": "PROPOSED_NOT_VERIFIED", "comparison": [{"id": i.id, "groups": [list(g) for g in i.groups]} for i in result.analysis.ranked],
                  "feasible_found": len(result.analysis.feasible), "pareto": len(result.analysis.frontier),
                  "recommended_candidate": leader.id, "search": result.analysis.search}
    return {
        "pool": [cand(arch, c, prefs, drivers=False) for c in result.analysis.feasible],
        "frontier_ids": [c.id for c in result.analysis.frontier],
        "ranked_ids": [c.id for c in result.analysis.ranked],
        "origins": result.origins, "summary": result.summary, "search": result.analysis.search,
        "tied_with_leader": tied_with_leader(result),
        "options_limit5": hybrid_options(result, prefs, names, ranking=ranking),
        "optimizer_summary": optimizer_summary(comparison),
        "leader": {"id": leader.id, "k": len(leader.groups), "groups": [list(g) for g in leader.groups]},
    }


def count_summary(record, options, selection, recheck):
    """dacn_flow_ui._count_summary: what the receipt carries back to DACN."""
    out = {"provenance": "LLM_PROPOSAL+GUARD+HUMAN_DECISION"}
    if record:
        out.update(model=record["model"], prompt_version=record["prompt_version"],
                   signals={k: record["signals"][k] for k in ("max_quanta_without_cutting_sync", "max_quanta_if_unknown_edges_are_sync",
                                                              "distinct_component_characteristic_sets", "data_store_count", "min_quanta")},
                   proposals=[{"llm_count": r["llm_count"], "guarded_count": r["guarded_count"], "guard_reason": r["guard_reason"][:400],
                               "rationale": r["rationale"][:400], "checks": [i[:400] for i in r["checks"]][:6], "criteria": r["criteria"][:5]}
                              for r in record["proposals"]],
                   options=[{k: r[k] for k in ("option", "k", "id", "groups", "group_names", "score", "vector", "sources", "tradeoff", "llm_rationale")}
                            for r in options])
    if selection:
        stale = (recheck or {}).get("status") == "STALE"
        out["selection"] = {**{k: selection[k] for k in ("option", "modified", "groups", "k", "score", "vector", "guard_status",
                                                         "guard_warnings", "actor", "rationale", "recorded_at")},
                            "state": "STALE" if stale else "CONFIRMED",
                            **({"recheck_status": recheck["guard"]["status"],
                                "recheck_findings": [*recheck["guard"]["blocking"], *recheck["guard"]["warnings"]][:8]} if stale else {})}
    return out


def clinic_round_flow():
    prefs, ranking = Preferences(), "SYNC_FIRST"
    raw = FIXTURE.read_bytes()
    arch0, handoff = parse_dacn_handoff(raw)
    names = {c.id: c.name for c in arch0.components}
    doc = {"case": "clinic_round_flow", "preferences": prefs.model_dump(), "ranking": ranking,
           "input": {"handoff_package": json.loads(raw)}, "expected": {}}
    exp = doc["expected"]
    exp["import"] = {"architecture": arch0.model_dump(mode="json"),
                     "summary": {k: handoff[k] for k in ("package_sha256", "requirement_assignments", "open_gaps", "review_status", "quality_proposals")}}
    exp["import_analysis"] = analysis_dump(arch0, prefs)

    # Step 2–5 LLM assist (round 1): request + validation of the recorded answer.
    payload, flags = assist_request(arch0, handoff, None)
    suggestions, issues = assist_validate(arch0, handoff, RECORDED_ASSIST)
    exp["assist_round1"] = {"request": payload, "input_flags": flags, "recorded_answer": RECORDED_ASSIST,
                            "suggestions": suggestions, "issues": issues}
    mapping, modes, quality = form_defaults(arch0, handoff, suggestions)
    exp["round1_form_defaults"] = {"mapping": mapping, "modes": {edge_key(i): m for i, m in modes.items()},
                                   "quality": {q: {"iso": v[1], "component_ids": v[2], "apply": v[3]} for q, v in quality.items()}}
    arch1, review1 = apply_round(arch0, handoff, 1, mapping, modes, quality, suggestions)
    exp["round1_review"] = {"record": review1, "architecture": arch1.model_dump(mode="json")}
    exp["round1_analysis"] = analysis_dump(arch1, prefs)
    exp["round1_best_with_count"] = best_with_count_dump(arch1, prefs, ranking)

    # Step 6: solver + recorded LLM partition proposal.
    run = llm_run(arch1, [RECORDED_PARTITION["candidates"][0]])
    exp["round1_partition_run"] = scrub(run, {"input_digest", "proposals_digest"})
    hybrid = hybrid_dump(arch1, prefs, ranking, run)
    exp["round1_hybrid"] = hybrid

    # Step 6a: quantum count.
    count_request = qc.build_request(arch1)
    record, count_issues = qc.validate(arch1, RECORDED_COUNT)
    record = {"model": "qwen3:4b", "prompt_version": qc.PROMPT_VERSION, "input_digest": qc.architecture_digest(arch1), **record}
    options = qc.three_options(arch1, record, prefs, names, ranking, hybrid["leader"]["k"])
    exp["round1_count"] = {"request": count_request, "recorded_answer": RECORDED_COUNT, "validated": scrub(record, {"input_digest"}),
                           "issues": count_issues, "options": options}
    last = options[-1]
    where = {c: i for i, g in enumerate(last["groups"], 1) for c in g}
    where[arch1.components[0].id] = len(arch1.components)    # the test moves C1 into the last quantum slot
    grouped = {}
    for c in arch1.components:
        grouped.setdefault(where[c.id], []).append(c.id)
    edited = qc.canonical(grouped.values())
    guard_plain = qc.verify_partition(arch1, last["groups"], prefs, options, last["option"])
    guard_edit = qc.verify_partition(arch1, edited, prefs, options, last["option"])
    selection = qc.confirm_selection(arch1, guard_edit, edited, actor="Sang", rationale="Chọn theo trade-off, sửa vị trí C1.")
    exp["round1_selection"] = {"picked": last["option"], "edited_groups": edited,
                               "guard_unedited": scrub(guard_plain, VOLATILE | {"input_digest", "digest"}),
                               "guard_edited": scrub(guard_edit, VOLATILE | {"input_digest", "digest"}),
                               "selection": scrub(selection, VOLATILE | {"input_digest", "guard_digest"}),
                               "recheck_same_round": qc.recheck_selection(arch1, selection, prefs, options),
                               "count_summary": scrub(count_summary(record, options, selection, qc.recheck_selection(arch1, selection, prefs, options)))}

    # Loop back: round 2 with feedback, the reviewer sets E1 to ASYNC.
    entry = {"round": 1, "leading_candidate": {"id": hybrid["leader"]["id"], "groups": hybrid["leader"]["groups"],
                                               "score": next(c["score"] for c in hybrid["pool"] if c["id"] == hybrid["leader"]["id"]),
                                               "origin": hybrid["origins"].get(hybrid["leader"]["id"], {}).get("origin", "SOLVER")},
             "cross_quantum_sync_edges": [f"{e.source}→{e.target}" for e in arch1.interactions if e.mode == "SYNC"
                                          and {c: i for i, g in enumerate(hybrid["leader"]["groups"]) for c in g}[e.source]
                                          != {c: i for i, g in enumerate(hybrid["leader"]["groups"]) for c in g}[e.target]],
             "reviewer_rationale": "Vòng 1: theo requirement.", "reviewer_feedback": "REL2 nên ASYNC; tách Kiểm soát truy cập."}
    payload2, _ = assist_request(arch1, handoff, entry)
    exp["assist_round2_request_user_content"] = payload2["messages"][1]["content"]
    mapping2, modes2, quality2 = form_defaults(arch1, handoff, {"mapping": {}, "interactions": {}, "quality": {}})
    modes2[0] = "ASYNC"
    arch2, review2 = apply_round(arch1, handoff, 2, mapping2, modes2, quality2, {"mapping": {}, "interactions": {}, "quality": {}})
    exp["round2_review"] = {"record": review2, "architecture": arch2.model_dump(mode="json")}
    exp["round2_analysis"] = analysis_dump(arch2, prefs)
    recheck = qc.recheck_selection(arch2, selection, prefs, None)
    exp["round2_recheck"] = scrub(recheck, VOLATILE | {"input_digest", "digest"})
    exp["round2_count_summary_without_new_record"] = scrub(count_summary(None, [], selection, recheck))
    doc["produced_by"] = ("make_parity.py::clinic_round_flow: parse_dacn_handoff(fixture) -> dacn_llm_assist.validate(recorded answer of "
                          "tests/test_dacn_round_flow.py) -> pure copy of dacn_flow_ui._apply_round with form defaults -> analyze(SYNC_FIRST) -> "
                          "studio_hybrid.combine with the recorded LLM partition -> quantum_count.validate(recorded proposals 3 and 1) -> "
                          "three_options -> verify_partition/confirm_selection (C1 moved to last slot) -> round 2 (E1 ASYNC) -> recheck_selection")
    write("clinic_round_flow", doc)


def static_case(name, arch, produced_by, *, prefs=None, extra=None):
    prefs = prefs or Preferences()
    doc = {"case": name, "produced_by": produced_by, "preferences": prefs.model_dump(),
           "input": {"architecture": arch.model_dump(mode="json")}, "expected": {"analysis": analysis_dump(arch, prefs)}}
    if len(arch.components) <= 8:
        doc["expected"]["best_with_count_SYNC_FIRST"] = best_with_count_dump(arch, prefs)
        doc["expected"]["count_signals"] = qc.signals(arch)
    if extra:
        doc["expected"].update(extra(arch, prefs))
    write(name, doc)


def count_cases():
    cases = []
    # test_code_keeps_three_options_with_an_llm_count_among_them
    a = chain(6, asyncs={1, 3})
    rec, iss = qc.validate(a, {"proposals": [proposal(5), proposal(2)]})
    cases.append(("count_chain6_async13", a, rec, iss, 1, "tests/test_quantum_count.py::test_code_keeps_three_options_with_an_llm_count_among_them"))
    # test_three_options_still_offered_when_the_guard_collapses_every_count
    a = chain(4)
    rec, iss = qc.validate(a, {"proposals": [proposal(3), proposal(2)]})
    cases.append(("count_chain4_all_sync_collapse", a, rec, iss, 1, "tests/test_quantum_count.py::test_three_options_still_offered_when_the_guard_collapses_every_count"))
    # test_guard_blocks_broken_edits_and_flags_cut_sync_edges (leader_count None)
    a = chain(4, asyncs={1})
    rec, iss = qc.validate(a, {"proposals": [proposal(2), proposal(1)]})
    cases.append(("count_chain4_async1_guard", a, rec, iss, None, "tests/test_quantum_count.py::test_guard_blocks_broken_edits_and_flags_cut_sync_edges"))
    # UNKNOWN edges: chain of 5 with one UNKNOWN and one ASYNC; LLM asks for 4 and 2.
    a = chain(5, asyncs={3}, unknown={1})
    rec, iss = qc.validate(a, {"proposals": [proposal(4), proposal(2, "S75-ASYNC-SPLIT", ("E4",))]})
    cases.append(("count_chain5_unknown1_async3", a, rec, iss, 1, "new case: chain(5, asyncs={3}, unknown={1}); recorded proposals k=4 and k=2"))
    for name, arch, record, issues, leader, origin in cases:
        prefs = Preferences()
        opts = qc.three_options(arch, record, prefs, {}, "SYNC_FIRST", leader)
        guards = []
        for row in opts:
            guards.append(scrub(qc.verify_partition(arch, row["groups"], prefs, opts, row["option"]), VOLATILE | {"input_digest", "digest"}))
        extra_guards = []
        if name == "count_chain4_async1_guard":
            for groups in ([["C1"], ["C2", "C3", "C4"]], [["C1", "C2"], ["C3"]]):
                extra_guards.append({"groups": groups, "result": scrub(qc.verify_partition(arch, groups, prefs, opts, "A" if opts[0]["k"] == 2 else next(r["option"] for r in opts if r["k"] == 2)),
                                                                       VOLATILE | {"input_digest", "digest"})})
            # recheck after E2 becomes SYNC (test_confirmation_needs_a_fresh_passing_guard_and_is_rechecked_after_changes)
            groups = [["C1", "C2"], ["C3", "C4"]]
            guard = qc.verify_partition(arch, groups, prefs)
            sel = qc.confirm_selection(arch, guard, groups, actor="Sang", rationale="Tách ở chỗ ASYNC.")
            extra_guards.append({"recheck_after_all_sync": scrub(qc.recheck_selection(chain(4), sel, prefs), VOLATILE | {"input_digest", "digest"}),
                                 "selection": scrub(sel, VOLATILE | {"input_digest", "guard_digest"})})
        doc = {"case": name, "produced_by": f"make_parity.py::count_cases ({origin})", "preferences": prefs.model_dump(), "ranking": "SYNC_FIRST",
               "leader_count": leader, "input": {"architecture": arch.model_dump(mode="json"),
                                                 "recorded_answer": None},
               "expected": {"signals": qc.signals(arch), "validated": record, "issues": issues, "options": opts,
                            "guard_per_option": guards, "extra_guards": extra_guards,
                            "analysis": analysis_dump(arch, prefs), "best_with_count_SYNC_FIRST": best_with_count_dump(arch, prefs)}}
        write(name, doc)


def exhaustive_direct(arch, prefs, ranking):
    """Exact frontier for >8 components by direct enumeration (what analyze() does for <=8), for gold beyond 8."""
    profiles, rules = component_profiles(arch), hard_constraints(arch)
    feasible = []
    count = 0
    for count, groups in enumerate(_partitions([c.id for c in arch.components]), 1):
        c = _evaluate(arch, profiles, rules, groups, count)
        if c is not None:
            feasible.append(c)
    vectors = sorted({c.vector for c in feasible})
    front = []
    for v in vectors:
        if not any(all(a <= b for a, b in zip(o, v)) for o in front):
            front.append(v)
    frontier = [c for c in feasible if c.vector in set(front)]
    ranked = sorted(frontier, key=lambda c: ranking_key(c, prefs, ranking))
    best_per_k = {}
    for c in feasible:
        k = len(c.groups)
        if k not in best_per_k or ranking_key(c, prefs, ranking) < ranking_key(best_per_k[k], prefs, ranking):
            best_per_k[k] = c
    return count, feasible, frontier, ranked, best_per_k


def cpsat_case():
    arch = chain(10, asyncs={4})
    prefs = Preferences()
    started = time.perf_counter()
    count, feasible, frontier, ranked, best_per_k = exhaustive_direct(arch, prefs, "SYNC_FIRST")
    elapsed = time.perf_counter() - started
    cp = analyze(arch, prefs, ranking="SYNC_FIRST", time_limit_seconds=8.0)
    doc = {"case": "chain10_async4_cpsat", "preferences": prefs.model_dump(), "ranking": "SYNC_FIRST",
           "produced_by": "make_parity.py::cpsat_case: chain(10, asyncs={4}) (tests/test_quantum_count.py::test_cpsat_path_respects_the_requested_count). "
                          "exact_by_enumeration = the <=8 exhaustive algorithm run on 10 components (Bell(10)=115975) = exact gold; "
                          "python_cpsat = what analyze() returns (CP-SAT found pool, seed 611, 1 worker, 8 s) = reference only.",
           "input": {"architecture": arch.model_dump(mode="json")},
           "expected": {
               "exact_by_enumeration": {"enumerated": count, "feasible_count": len(feasible), "python_seconds": round(elapsed, 2),
                                        "frontier": [cand(arch, c, prefs, drivers=False) for c in frontier],
                                        "ranked_ids_SYNC_FIRST": [c.id for c in ranked],
                                        "best_per_k_SYNC_FIRST": {str(k): cand(arch, c, prefs, drivers=False) for k, c in sorted(best_per_k.items())}},
               "python_cpsat": {"search": {k: v for k, v in cp.search.items() if k not in {"elapsed_seconds", "attempts", "solver_version"}},
                                "attempt_objectives": [{k: v for k, v in a.items() if k not in {"wall_seconds", "branches", "best_bound_numeric"}} for a in cp.search.get("attempts", [])],
                                "pool": [cand(arch, c, prefs, drivers=False) for c in cp.feasible],
                                "frontier_ids": [c.id for c in cp.frontier], "ranked_ids": [c.id for c in cp.ranked]},
               "python_best_with_count": [{"k": k, "status": s, "best": cand(arch, b, prefs, drivers=False) if b else None}
                                          for k in (2, 3) for b, s in [qc.best_with_count(arch, k, prefs)]],
           }}
    write("chain10_async4_cpsat", doc)


def ticket10_case():
    """A 10-component case with every cost axis active, exact gold by enumeration plus the Python CP-SAT pool."""
    data = ticket_example().model_dump(mode="json")
    data["components"] += [{"id": "NOTIFY", "name": "Notification", "characteristics": [], "characteristic_requirements": {}},
                           {"id": "AUDIT", "name": "Audit Log", "characteristics": [], "characteristic_requirements": {}},
                           {"id": "BILLING", "name": "Billing", "characteristics": [], "characteristic_requirements": {}},
                           {"id": "SEARCH", "name": "Ticket Search", "characteristics": [], "characteristic_requirements": {}}]
    data["interactions"] += [
        {"source": "COMPLETE", "target": "NOTIFY", "mode": "ASYNC", "weight": 1, "basis": "Prepared: notice sent after completion."},
        {"source": "ROUTE", "target": "AUDIT", "mode": "ASYNC", "weight": 2, "basis": "Prepared: audit written later."},
        {"source": "COMPLETE", "target": "BILLING", "mode": "SYNC", "weight": 3, "basis": "Prepared: billing confirms before completion returns."},
        {"source": "SEARCH", "target": "REPORT", "mode": "SYNC", "weight": 1, "basis": "Prepared: search reads the report index."},
        {"source": "SEARCH", "target": "CREATE", "mode": "UNKNOWN", "weight": 1, "basis": "Prepared: mode not stated."}]
    data["stores"].append({"id": "BILL_DB", "name": "Billing DB", "members": ["BILLING", "COMPLETE"], "policy": "SPLITTABLE", "weight": 2,
                           "basis": "Prepared: invoices read ticket completion data."})
    for r in data["requirements"]:
        if r["id"] == "NFR-01":
            r["quality_allocations"] = [{"characteristic": "Performance efficiency", "component_ids": ["CREATE", "ROUTE", "SEARCH"], "source_quote": ""}]
        if r["id"] == "NFR-02":
            r["quality_allocations"] = [{"characteristic": "Reliability", "component_ids": ["REPORT", "AUDIT"], "source_quote": ""}]
        if r["id"] == "NFR-03":
            r["quality_allocations"] = [{"characteristic": "Security", "component_ids": ["PROFILE", "BILLING"], "source_quote": ""}]
    arch = Architecture.model_validate(data)
    prefs = Preferences()
    out = {"case": "ticket10_all_axes", "preferences": prefs.model_dump(),
           "produced_by": "make_parity.py::ticket10_case: ticket_example() + NOTIFY, AUDIT, BILLING, SEARCH, 5 more edges (one UNKNOWN), "
                          "a SPLITTABLE store of weight 2 and three ISO allocations. exact_by_enumeration = exhaustive algorithm on 10 components "
                          "(exact gold, P-ids from the full enumeration); python_cpsat_* = analyze() output (found pool, reference only).",
           "input": {"architecture": arch.model_dump(mode="json")}, "expected": {}}
    for ranking in RANKINGS:
        started = time.perf_counter()
        count, feasible, frontier, ranked, best_per_k = exhaustive_direct(arch, prefs, ranking)
        out["expected"][f"exact_by_enumeration_{ranking}"] = {
            "enumerated": count, "feasible_count": len(feasible), "python_seconds": round(time.perf_counter() - started, 2),
            "frontier": [cand(arch, c, prefs, drivers=False) for c in frontier], "ranked_ids": [c.id for c in ranked],
            "best_per_k": {str(k): cand(arch, c, prefs, drivers=False) for k, c in sorted(best_per_k.items())}}
        cp = analyze(arch, prefs, ranking=ranking, time_limit_seconds=8.0)
        out["expected"][f"python_cpsat_{ranking}"] = {
            "search": {k: v for k, v in cp.search.items() if k not in {"elapsed_seconds", "attempts", "solver_version"}},
            "attempt_objectives": [{k: v for k, v in a.items() if k not in {"wall_seconds", "branches", "best_bound_numeric"}} for a in cp.search.get("attempts", [])],
            "pool": [cand(arch, c, prefs, drivers=False) for c in cp.feasible], "ranked_ids": [c.id for c in cp.ranked]}
    out["expected"]["count_signals"] = qc.signals(arch)
    write("ticket10_all_axes", out)


def timing():
    """Python enumeration cost per n (all-SYNC chain, no constraints) to size the exhaustive limit."""
    rows = []
    for n in range(6, 12):
        arch = chain(n, asyncs={2})
        profiles, rules = component_profiles(arch), hard_constraints(arch)
        started = time.perf_counter()
        count = 0
        for count, groups in enumerate(_partitions([c.id for c in arch.components]), 1):
            _evaluate(arch, profiles, rules, groups, count)
        rows.append({"n": n, "partitions": count, "python_seconds": round(time.perf_counter() - started, 3)})
        print(rows[-1])
    write("timing_python_enumeration", {"case": "timing", "produced_by": "make_parity.py::timing (chain(n), one ASYNC edge, wall clock on the dev Mac)", "rows": rows})


def main():
    clinic_round_flow()
    # Clinic as test_quantum_count.clinic(): every dependency SYNC, R3 Performance on C1.
    arch, _ = parse_dacn_handoff(FIXTURE.read_bytes())
    data = arch.model_dump(mode="json")
    for e in data["interactions"]:
        e["mode"] = "SYNC"
    data["requirements"][2]["quality_allocations"] = [{"characteristic": "Performance efficiency", "component_ids": ["C1"], "source_quote": data["requirements"][2]["text"]}]
    static_case("clinic_all_sync_r3_perf", Architecture.model_validate(data),
                "make_parity.py: tests/test_quantum_count.py::clinic() (all SYNC, R3 Performance efficiency on C1)")
    data2 = deepcopy(data)
    data2["interactions"][0]["mode"] = "ASYNC"
    static_case("clinic_e1_async_r3_perf", Architecture.model_validate(data2),
                "make_parity.py: tests/test_quantum_count.py::clinic(asyncs={'E1'})")
    # Ticket example: stores (KEEP_SHARED + SPLITTABLE), keep_apart, manual characteristics, SYNC+ASYNC with weights.
    static_case("ticket_example", ticket_example(), "make_parity.py: eqcr.quantum_example.ticket_example() (6 components, 3 stores, 1 keep_apart)")
    static_case("ticket_example_custom_weights", ticket_example(),
                "make_parity.py: ticket_example() with Preferences(sync=10, data=1, async_seam=0, characteristics=5)",
                prefs=Preferences(sync=10, data=1, async_seam=0, characteristics=5))
    # UNKNOWN edge with score interval: report §UNKNOWN interactions (P031 [4,5], P011 [6,9]).
    t = ticket_example().model_dump(mode="json")
    t["interactions"][0]["mode"] = "UNKNOWN"
    static_case("ticket_unknown_create_route", Architecture.model_validate(t),
                "make_parity.py: ticket_example() with CREATE->ROUTE set to UNKNOWN (integrated report worked example for score bounds)")
    # INFEASIBLE: transitive KEEP_SHARED + LOCAL_TRANSACTION chain against KEEP_APART (tests/test_studio_conflicts.py).
    infeasible = Architecture.model_validate({
        "components": [{"id": key, "name": f"Module {key}"} for key in "ABCDE"],
        "stores": [{"id": "DB", "name": "Shared DB", "members": ["A", "B"], "policy": "KEEP_SHARED", "basis": "Same store"}],
        "interactions": [
            {"source": "B", "target": "C", "mode": "SYNC", "local_transaction": True, "basis": "Local transaction one"},
            {"source": "D", "target": "E", "mode": "SYNC", "local_transaction": True, "basis": "Local transaction two"}],
        "keep_apart": [{"left": "A", "right": "C", "basis": "Isolate A/C"}, {"left": "D", "right": "E", "basis": "Isolate D/E"}]})
    static_case("infeasible_transitive_abcde", infeasible,
                "make_parity.py: tests/test_studio_conflicts.py::test_transitive_and_independent_conflicts_return_every_minimal_repair (INFEASIBLE)",
                extra=lambda a, p: {"minimal_repairs_out_of_scope_reference": [
                    {"rules": [{"kind": r.kind, "index": r.index, "components": list(r.components)} for r in rep.rules], "feasible_after": rep.feasible}
                    for rep in minimal_repairs(a, hard_constraints(a))]})
    oc10 = replay_architecture(oracle_ticket_cases()["OC-10"], "oracle")
    static_case("infeasible_oc10_ticket", oc10,
                "make_parity.py: replay_architecture(oracle_ticket_cases()['OC-10'], 'oracle') (tests/test_studio_conflicts.py::test_oc10...) INFEASIBLE, one-hop witness")
    count_cases()
    cpsat_case()
    ticket10_case()
    timing()


if __name__ == "__main__":
    main()
