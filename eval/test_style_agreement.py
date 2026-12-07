"""Run with python -m unittest discover -s eval -p test_style_agreement.py."""
import csv
import runpy
import tempfile
import unittest
from pathlib import Path

module = runpy.run_path(str(Path(__file__).with_name("style-agreement.py")))
agreement, score = module["agreement"], module["score"]


class AgreementTests(unittest.TestCase):
    def test_nominal_chance_and_degenerate_marginals(self):
        self.assertEqual(agreement([("x", "x"), ("y", "x"), ("x", "y"), ("y", "y")], False)["kappa"], 0)
        self.assertIsNone(agreement([("x", "x")], False)["kappa"])
        self.assertIsNone(agreement([], True)["kappa"])

    def test_ordinal_distances(self):
        rows = [("should_not", "should_not"), ("fits_naturally", "extra_effort")]
        self.assertAlmostEqual(agreement(rows, True)["kappa"], 2 / 3)

    def test_join_and_applicability(self):
        with tempfile.TemporaryDirectory() as directory:
            sheet = Path(directory) / "coder.csv"
            with sheet.open("w", newline="", encoding="utf-8") as stream:
                writer = csv.writer(stream)
                writer.writerow(module["FIELDS"])
                changed = False
                for (task, item), (url, label) in reversed(list(module["items"]())):
                    if task == "C" and label == "n/a" and not changed:
                        label, changed = "risky", True
                    writer.writerow((task, item, url, label, "synthetic test"))
            self.assertFalse(score(sheet, reference=sheet)["disagreements"])
            result = score(sheet)
            self.assertEqual(len(result["disagreements"]), 1)
            self.assertEqual(result["agreement"]["C"]["kappa"], 1)
            self.assertLess(result["agreement"]["C-applicability"]["kappa"], 1)
            with sheet.open("a", newline="", encoding="utf-8") as stream:
                csv.writer(stream).writerow(("drivers", "Wix", "", "none", "synthetic test"))
            with self.assertRaisesRegex(ValueError, "Duplicate"):
                score(sheet)

