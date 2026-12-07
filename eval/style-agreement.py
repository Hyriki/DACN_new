"""Prepare a blind coding sheet or compare a completed sheet with the frozen project coding."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "knowledge/style-selection"
GRADES = ("should_not", "risky", "extra_effort", "fits_naturally")
FIELDS = ("task", "item", "source_url", "label", "evidence")


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def items():
    compat = ROOT / "04_compatibility"
    drivers = {r["system"]: r["drivers"] for r in read(ROOT / "05_validation/observed_drivers.csv")}
    for row in read(compat / "observed_systems.csv"):
        system, url = row["system"], row["source_url"]
        for task in ("level_1", "level_2", "drivers"):
            labels = drivers[system] if task == "drivers" else row[task]
            yield (task, system), (url, labels or "none")
    for task, name, left, right in (
        ("C", "style_compatibility.csv", "system_style_L1", "quantum_style_L2"),
        ("A", "style_pair_affinity.csv", "style_a", "style_b"),
    ):
        for row in read(compat / name):
            if row[left] != row[right]:
                yield (task, row[left] + "|" + row[right]), ("", row["level"])


def canonical(label, task):
    if task in ("C", "A"):
        if task == "C" and label == "n/a":
            return label
        if label not in GRADES:
            raise ValueError(f"Invalid grade {label!r}. Expected one of {GRADES}")
        return label
    sep = ";" if task == "drivers" else "+"
    names = [s.strip() for s in label.split(sep)]
    if not all(names) or len(names) != len(set(names)) or ("none" in names and len(names) > 1):
        raise ValueError(f"Invalid label set {label!r}")
    return sep.join(sorted(names))


def agreement(pairs, ordinal):
    """Cohen's kappa computed from observed and independent-marginal disagreement."""
    n = len(pairs)
    if not n:
        return {"n": 0, "exact": 0, "kappa": None}
    first, second = Counter(x for x, _ in pairs), Counter(y for _, y in pairs)

    def distance(a, b):
        return abs(GRADES.index(a) - GRADES.index(b)) if ordinal else int(a != b)

    observed = sum(distance(x, y) for x, y in pairs) / n
    expected = sum(nx * ny * distance(x, y) for x, nx in first.items() for y, ny in second.items()) / n**2
    return {"n": n, "exact": sum(a == b for a, b in pairs),
            "kappa": 1 - observed / expected if expected else None}


def reviewed_labels(sheet, expected):
    labels = {}
    for row in read(sheet):
        key = row["task"], row["item"]
        if key in labels or key not in expected:
            raise ValueError(f"Duplicate or unknown item {key}")
        if not row["label"].strip() or not row["evidence"].strip():
            raise ValueError(f"Missing label or evidence for {key}")
        labels[key] = canonical(row["label"].strip(), key[0])
    if labels.keys() != expected.keys():
        raise ValueError(f"Missing {len(expected.keys() - labels.keys())} review items")
    return labels


def score(sheet, reference=None):
    baseline = {key: canonical(value[1], key[0]) for key, value in items()}
    if reference:
        baseline = reviewed_labels(reference, baseline)
    reviewer = reviewed_labels(sheet, baseline)
    paired, disagreements = {}, []
    for (task, item), a in baseline.items():
        b = reviewer[(task, item)]
        paired.setdefault(task, []).append((a, b))
        if a != b:
            disagreements.append({"task": task, "item": item, "reference": a, "reviewer": b})
    cross = paired["C"]
    paired["C-applicability"] = [(a == "n/a", b == "n/a") for a, b in cross]
    paired["C"] = [(a, b) for a, b in cross if "n/a" not in (a, b)]
    return {"agreement": {k: agreement(v, k in ("C", "A")) for k, v in paired.items()},
            "disagreements": disagreements}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("prepare", "score"))
    parser.add_argument("sheet", type=Path)
    parser.add_argument("--reference", type=Path, help="First human sheet for a human-human comparison")
    args = parser.parse_args()
    if args.reference and args.action != "score":
        parser.error("--reference applies only to score")
    if args.action == "score":
        print(json.dumps(score(args.sheet, args.reference), indent=2))
    else:
        with args.sheet.open("x", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(FIELDS)
            for (task, item), (url, _) in items():
                writer.writerow((task, item, url, "", ""))


if __name__ == "__main__":
    main()
