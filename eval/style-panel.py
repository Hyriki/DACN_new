"""Prepare the December human panel or compare two returned forms on the frozen input revision."""
import argparse
import csv
import hashlib
import json
import runpy
from pathlib import Path

LEGACY = runpy.run_path(str(Path(__file__).with_name("style-agreement.py")))
ROOT = LEGACY["ROOT"]
BASE = "64e56c5a2c5df6aa232e77b8d64f9a7267d2e042"
FIELDS = ("commit", "cohort", "task", "item", "focus", "source_url", "label", "evidence")
FOCUS = {
    "Uber DOMA": "One platform service in DOMA",
    "Monzo": "One Go banking service in the 2020 account",
    "The New York Times": "Denormalizer Java application",
    "LinkedIn": "Profile attribute standardizer job",
    "Netflix Keystone": "Per-sink routing job in the deployment described in 2016",
    "Supabase": "Realtime service",
    "Sentry Snuba": "One Python ingestion consumer",
    "OpenTelemetry Astronomy Shop": "Demo 2.0.2 Collector process handling traces",
    "Kubernetes scheduling control loop": "Default scheduling path inside kube-scheduler v1.33",
    "OpenStack Identity": "Keystone 27.0.0 Identity API user lookup inside one worker",
}
BOUNDARIES = {"same_unit", "cross_unit", "unclear"}
INPUTS = ("03_practices/practice_cases.csv", "04_compatibility/observed_systems.csv", "04_compatibility/style_compatibility.csv",
          "04_compatibility/style_pair_affinity.csv", "04_compatibility/style_features.csv",
          "05_validation/observed_drivers.csv", "05_validation/observed_l2_scope.csv",
          "05_validation/l2_member_evidence.csv", "05_validation/multistyle_l2_cases.csv",
          "05_validation/multistyle_l2_member_evidence.csv")
read = LEGACY["read"]


def check_revision():
    repo = ROOT.parents[1]
    manifest = json.loads((repo / "docs/handoff/p1-llm-panel/frozen-inputs.json").read_text(encoding="utf-8"))
    for path in [ROOT / name for name in INPUTS] + [repo / "eval/style-agreement.py"]:
        digest = hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        if manifest[path.relative_to(repo).as_posix()] != digest:
            raise ValueError(f"Panel input has changed since {BASE}: {path.name}")


def panel():
    rows = []
    for (task, item), (url, _) in LEGACY["items"]():
        rows.append((BASE, "original", task, item, "", url))
    for cohort, scopes, ledger in (
        ("historical7", "observed_l2_scope.csv", "l2_member_evidence.csv"),
        ("composite3", "multistyle_l2_cases.csv", "multistyle_l2_member_evidence.csv"),
    ):
        directory = ROOT / "05_validation"
        evidence = read(directory / ledger)
        for row in read(directory / scopes):
            system = row["system"]
            urls = row["sources"].split(";")
            for entry in evidence:
                if entry["system"] == system:
                    urls.extend(entry["source"].split(";"))
            # Remove fragment hints, the pages themselves remain available to both coders.
            sources = ";".join(dict.fromkeys(url.partition("#")[0] for url in urls if url))
            for task in ("parent", "boundary", "child_styles", "child_drivers"):
                rows.append((BASE, cohort, task, system, FOCUS[system], sources))
    return rows


def historical_cases():
    rows = read(ROOT / "03_practices/practice_cases.csv")
    return [row for row in rows if row["case_id"] in {f"PC{i:02}" for i in range(1, 20)}]


def d3_panel():
    rows = []
    for case in historical_cases():
        focus = case["organization"] + " (" + case["decision_year"] + ")"
        sources = ";".join(s for s in (case["source_url"], case["secondary_url"]) if s)
        if case["case_id"] == "PC16":
            sources += ";https://www.confluent.io/blog/publishing-apache-kafka-new-york-times/"
        if case["case_id"] == "PC18":
            sources += ";https://signalvnoise.com/svn3/the-majestic-monolith/"
        for task in ("style_from", "style_to", "label_confidence", "outcome"):
            rows.append((BASE, "historical19", task, case["case_id"], focus, sources))
    return rows


def pilot_panel():
    path = ROOT / "05_validation/d3_pilot/pilot_coded_cases.csv"
    revision = "sha256:" + hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    cases = read(path)
    if [r["case_id"] for r in cases] != [f"PC-P{i:02}" for i in range(1, 18)]:
        raise ValueError("Unexpected D3 pilot roster")
    rows = []
    for case in cases:
        focus = case["source_case_ref"] or case["organization"]
        for task in ("style_from", "style_to", "label_confidence", "outcome"):
            rows.append((revision, "pilot17", task, case["case_id"], focus, case["source_url"]))
    return rows


def prepare(path, rows):
    with path.open("x", newline="", encoding="utf-8-sig") as out:
        writer = csv.writer(out)
        writer.writerow(FIELDS)
        writer.writerows(row + ("", "") for row in rows)


def parse_label(raw, task, styles, cohort=None):
    if task in ("style_from", "style_to", "label_confidence", "outcome"):
        vocabulary = {
            "style_from": styles | {"monolith_unspecified", "unspecified", "n/a"},
            "style_to": styles | {"monolith_unspecified", "unspecified", "n/a"},
            "label_confidence": {"low", "medium", "high"},
            "outcome": {"positive", "negative", "mixed", "claimed", "not_extracted"},
        }
        if cohort == "pilot17":
            vocabulary["outcome"].update(("ongoing", "unknown"))
        if raw not in vocabulary[task]:
            raise ValueError(f"Unknown {task}: {raw}")
        return raw
    if task == "boundary":
        if raw not in BOUNDARIES:
            raise ValueError(f"Unknown boundary: {raw}")
        return raw
    if task in ("drivers", "child_drivers"):
        return LEGACY["canonical"](raw, "drivers")
    label = LEGACY["canonical"](raw, task)
    if task in ("level_1", "level_2", "child_styles", "parent") and label != "none":
        if set(label.split("+")) - styles:
            raise ValueError(f"Unknown style: {label}")
    return label


def load_form(path, expected):
    styles = {row["style"] for row in read(ROOT / "04_compatibility/style_features.csv")}
    labels = {}
    for row in read(path):
        key = row["cohort"], row["task"], row["item"]
        if key in labels or key not in expected:
            raise ValueError(f"Duplicate or unexpected item: {key}")
        if tuple(row[field] for field in FIELDS[:-2]) != expected[key]:
            raise ValueError(f"Changed commit, prompt or sources: {key}")
        if not (row["label"].strip() and row["evidence"].strip()):
            raise ValueError(f"Missing label or evidence: {key}")
        labels[key] = (parse_label(row["label"].strip(), row["task"], styles, row["cohort"]), row["evidence"].strip())
    if missing := expected.keys() - labels.keys():
        raise ValueError(f"Missing {len(missing)} items; first: {min(missing)}")
    return labels


def compare(first, second, rows, roster=None):
    if first.samefile(second):
        raise ValueError("Provide the two independently completed forms")
    expected = {(row[1], row[2], row[3]): row for row in rows}
    a, b = load_form(first, expected), load_form(second, expected)
    groups, differences = {}, []
    for key in expected:
        if roster is not None and key[2] not in roster:
            continue
        cohort, task, item = key
        left, right = a[key][0], b[key][0]
        group = f"{cohort}/{task}"
        pairs = groups.setdefault(group, [])
        if task == "C":
            groups.setdefault(group + "-applicability", []).append((left == "n/a", right == "n/a"))
        if task != "C" or "n/a" not in (left, right):
            pairs.append((left, right))
        if left != right:
            differences.append(dict(cohort=cohort, task=task, item=item, a=left, b=right,
                                    evidence_a=a[key][1], evidence_b=b[key][1]))
    metrics = {}
    for group, pairs in groups.items():
        weighted = group in ("original/C", "original/A")
        metric = LEGACY["agreement"](pairs, weighted)
        metrics[group] = dict(**metric, raw_agreement=metric["exact"]/len(pairs) if pairs else None,
                              method="linear_weighted" if weighted else "nominal")
    return dict(commit=rows[0][0], paired_items=sum(1 for key in expected if roster is None or key[2] in roster), agreement=metrics, disagreements=differences)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for name in ("prepare", "d3-prepare", "pilot-prepare"):
        sub.add_parser(name).add_argument("output", type=Path)
    for name in ("score", "d3-score", "pilot-score"):
        score = sub.add_parser(name)
        score.add_argument("first", type=Path)
        score.add_argument("second", type=Path)
        if name == "d3-score":
            score.add_argument("--roster", type=Path, help="Historical 17-ID subset only. Use pilot-score for D3.")
    args = parser.parse_args()
    check_revision()
    generator = {"d3": d3_panel, "pilot": pilot_panel}.get(args.action.split("-")[0], panel)
    rows = generator()
    if args.action.endswith("prepare"):
        prepare(args.output, rows)
    else:
        roster = None
        if getattr(args, "roster", None):
            ids = args.roster.read_text(encoding="utf-8-sig").split()
            roster = set(ids)
            if len(ids) != 17 or len(roster) != 17 or roster - {row[3] for row in rows}:
                parser.error("Roster must contain 17 distinct IDs from the historical 19")
        result = compare(args.first, args.second, rows, roster)
        if args.action == "d3-score":
            result["case_ids_scored"] = sorted(roster if roster else {row[3] for row in rows})
            result["population"] = "provided_roster" if roster else "all_19_candidates"
        if args.action == "pilot-score":
            result["population"] = "D3_pilot17"
            result["case_ids_scored"] = sorted({row[3] for row in rows})
        print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
