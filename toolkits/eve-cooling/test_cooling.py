"""モデルを読まずに動く単体テスト。

  python -m unittest test_cooling.py -v
"""
import json
import tempfile
import unittest
from pathlib import Path

from generate import run

ROWS = [{"doc": d, "split": s, "source": k, "index": 0} for d, s, k in (("0a", "train", "part"), ("0a", "train", "slice"), ("ab", "eval", "part"))]


class ResumeTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.out = Path(self.dir.name) / "replies" / "x.jsonl"

    def keys(self):
        return [(r["doc"], r["source"], r["index"]) for r in map(json.loads, self.out.read_text(encoding="utf-8").splitlines())]

    def test_resume_does_not_write_twice(self):
        self.assertEqual(run(ROWS, "train", "part", self.out, lambda r: ("[]", 1)), 1)
        self.assertEqual(run(ROWS, "train", "all", self.out, lambda r: ("[]", 1)), 1)
        self.assertEqual(run(ROWS, "train", "all", self.out, lambda r: self.fail("もう一度答えさせた")), 0)
        self.assertEqual(self.keys(), [("0a", "part", 0), ("0a", "slice", 0)])

    def test_resume_after_a_cut_line(self):
        run(ROWS, "train", "part", self.out, lambda r: ("[]", 1))
        with open(self.out, "a", encoding="utf-8") as f:
            f.write('{"doc": "0a", "sour')
        self.assertEqual(run(ROWS, "train", "all", self.out, lambda r: ("[]", 1)), 1)
        self.assertEqual(self.keys(), [("0a", "part", 0), ("0a", "slice", 0)])


if __name__ == "__main__":
    unittest.main()
