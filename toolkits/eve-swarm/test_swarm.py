"""モデルを読まずに動く単体テスト（数の取り出し・採点・引き上げの計算）。

  python -m unittest test_swarm.py -v
"""
import unittest

from domains import _gsm_target, _mcq_prompt, extract_number
from evaluate import same_number
from swarm_report import cascade, summarize


class NumberTest(unittest.TestCase):
    def test_extract_last_number(self):
        self.assertEqual(extract_number("He has 3 apples and buys 4. The answer is 7."), "7")
        self.assertEqual(extract_number("Total: 1,250 dollars."), "1250")
        self.assertEqual(extract_number("#### 42"), "42")
        self.assertEqual(extract_number("It is 18.0."), "18")
        self.assertEqual(extract_number("-5 degrees"), "-5")
        self.assertIsNone(extract_number("no digits here"))

    def test_same_number(self):
        self.assertTrue(same_number("7", "7"))
        self.assertTrue(same_number("7.00", "7"))
        self.assertFalse(same_number("8", "7"))
        self.assertFalse(same_number(None, "7"))

    def test_gsm_target_strips_calculator_marks(self):
        t = _gsm_target("She has 2+3=<<2+3=5>>5 cats.\n#### 5")
        self.assertNotIn("<<", t)
        self.assertTrue(t.endswith("The answer is 5."))

    def test_mcq_prompt_letters(self):
        p = _mcq_prompt("Q?", ["x", "y", "z", "w"], "en")
        self.assertIn("D. w", p)
        self.assertNotIn("E.", p)


class CascadeTest(unittest.TestCase):
    def rows(self):
        swarm = {
            "a": {"domain": "medical", "correct": True, "confidence": 0.9, "seconds": 1.0},
            "b": {"domain": "medical", "correct": False, "confidence": 0.2, "seconds": 1.0},
        }
        general = {
            "a": {"domain": "medical", "correct": False, "confidence": 0.5, "seconds": 3.0},
            "b": {"domain": "medical", "correct": True, "confidence": 0.5, "seconds": 3.0},
        }
        return swarm, general

    def test_no_escalation(self):
        s, g = self.rows()
        r = cascade(s, g, 0.0)
        self.assertEqual(r["per_domain"]["medical"], 0.5)
        self.assertEqual(r["escalated_share"], 0.0)
        self.assertEqual(r["seconds_total"], 2.0)

    def test_escalate_low_confidence_only(self):
        s, g = self.rows()
        r = cascade(s, g, 0.5)
        self.assertEqual(r["per_domain"]["medical"], 1.0)
        self.assertEqual(r["escalated_share"], 0.5)
        self.assertEqual(r["seconds_total"], 5.0)

    def test_escalate_all_equals_general(self):
        s, g = self.rows()
        r = cascade(s, g, 1.01)
        self.assertEqual(r["per_domain"]["medical"], 0.5)
        self.assertEqual(r["escalated_share"], 1.0)

    def test_summarize_macro(self):
        s, _ = self.rows()
        out = summarize("x", s)
        self.assertEqual(out["per_domain"]["medical"]["accuracy"], 0.5)
        self.assertEqual(out["macro_accuracy"], 0.5)


if __name__ == "__main__":
    unittest.main()
