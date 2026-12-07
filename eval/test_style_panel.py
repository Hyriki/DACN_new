import csv
import runpy
import tempfile
import unittest
from collections import Counter
from pathlib import Path

m = runpy.run_path(str(Path(__file__).with_name("style-panel.py")))


def write_form(path, rows, labels, change=None):
    with path.open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        writer.writerow(m["FIELDS"])
        for row in reversed(rows):
            label = labels.get(row[2], "none")
            writer.writerow((*row, change(row, label) if change else label, "synthetic test only"))


class PanelTests(unittest.TestCase):
    def test_blind_counts_and_sources(self):
        rows = m["panel"]()
        self.assertEqual(Counter(r[1] for r in rows), {"original": 156, "historical7": 28, "composite3": 12})
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "blank.csv"
            m["prepare"](path, rows)
            for row in m["read"](path):
                self.assertEqual((row["label"], row["evidence"]), ("", ""))
                if row["cohort"] != "original":
                    self.assertTrue(row["source_url"] and row["focus"])
            with self.assertRaises(FileExistsError):
                m["prepare"](path, rows)

    def test_comparison_and_disagreement(self):
        rows = m["panel"]()
        labels = {"A":"risky", "C":"n/a", "boundary":"unclear"}
        with tempfile.TemporaryDirectory() as tmp:
            a, b = (Path(tmp) / name for name in ("a.csv", "b.csv"))
            write_form(a, rows, labels)
            write_form(b, rows, labels, lambda r, lab: "pipeline" if r[2]=="child_styles" and r[3]=="Monzo" else lab)
            report = m["compare"](a,b,rows)
            self.assertEqual(report["paired_items"], 196)
            self.assertEqual(report["agreement"]["historical7/child_styles"]["exact"], 6)
            self.assertIsNone(report["agreement"]["original/C"]["raw_agreement"])
            self.assertEqual(report["agreement"]["original/C-applicability"]["n"], 72)
            self.assertEqual(report["disagreements"][0]["item"], "Monzo")
            with self.assertRaises(ValueError):
                m["compare"](a,a,rows)

    def test_data_integrity(self):
        rows = m["panel"]()[:1]
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "r.csv"
            expected = {(rows[0][1], rows[0][2], rows[0][3]):rows[0]}
            for wrong in ([("other", *rows[0][1:])], rows * 2, []):
                write_form(p, wrong, {})
                with self.assertRaises(ValueError):
                    m["load_form"](p,expected)
            write_form(p,rows,{"level_1":"invented"})
            with self.assertRaises(ValueError):
                m["load_form"](p,expected)
            m["prepare"](p.with_suffix(".blank"),rows)
            with self.assertRaises(ValueError):
                m["load_form"](p.with_suffix(".blank"),expected)

    def test_historical_candidates_and_roster(self):
        rows = m["d3_panel"]()
        self.assertEqual(len(rows),76)
        labels = {"style_from":"n/a","style_to":"layered","label_confidence":"high","outcome":"positive"}
        with tempfile.TemporaryDirectory() as tmp:
            a,b = (Path(tmp)/name for name in ("a","b"))
            write_form(a,rows,labels)
            write_form(b,rows,labels)
            self.assertEqual(m["compare"](a,b,rows)["paired_items"],76)
            roster = {f"PC{i:02}" for i in range(1,18)}
            result = m["compare"](a,b,rows,roster)
            self.assertEqual(result["paired_items"],68)
            self.assertEqual(result["agreement"]["historical19/label_confidence"]["n"],17)
