"""Offline serial and provider tests. No board, cloud or credentials required."""
from concurrent.futures import Future
from pathlib import Path
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistants
import eve


class Peer:
    def __init__(self, last):
        self.sent = []
        self.lines = iter([b"EVE READY 24 240 135 0 1", b"EVE START",
                           *([b"EVE PCM"] * 12), b"EVE END", last, b"EVE BUILD"])

    def read_until(self, *args):
        return next(self.lines)

    def read(self, size):
        return bytes(size)

    def write(self, data):
        self.sent.append(data)

    def submit(self, fn, *args):
        future = Future()
        try:
            future.set_result(fn(*args))
        except Exception as exc:
            future.set_exception(exc)
        return future


class Bridge(unittest.TestCase):
    def exercise(self, text, last, expected):
        peer = Peer(last)
        with tempfile.TemporaryDirectory() as folder, patch.object(eve, "ROOT", Path(folder)), \
             patch.object(eve, "transcribe", return_value=text), patch.object(eve, "speak") as speak, \
             patch.object(assistants, "query", return_value="テスト回答") as query:
            with self.assertRaises(StopIteration):
                eve.session(peer, peer, assistant=assistants)
            if expected:
                query.assert_called_once_with(expected, "質問")
                self.assertIn(f"EVE ASK {expected}送信: 質問\n".encode(), peer.sent)
                self.assertIn(b"EVE SAVED\n", peer.sent)
                speak.assert_called_once_with(peer, "テスト回答")
                saved, = Path(folder).iterdir()
                self.assertEqual(saved.read_text(), "テスト回答")
            else:
                query.assert_not_called()
                self.assertFalse(list(Path(folder).iterdir()))

    def test_confirm_once(self):
        for name in ("Codex", "Claude"):
            self.exercise(name + "、質問", b"EVE BUILD", name)

    def test_block(self):
        self.exercise("クロード、質問", b"EVE CANCEL", None)
        self.exercise("質問", b"EVE BUILD", None)
        self.exercise("コーデックス、質問", b"EVE READY 24 240 135 0 1", None)

    def test_recognition(self):
        self.assertEqual(assistants.confirm("コーデックス質問"), "Codex送信: 質問")
        self.assertEqual(assistants.confirm("クロード、質問"), "Claude送信: 質問")
        for bad in ["Claude", "Codex、" + "長"*29, "Codex、x\ny", "ClaudeCode", "別の人、質問"]:
            with self.assertRaises(ValueError):
                assistants.confirm(bad)

    def test_cli(self):
        with patch("assistants.shutil.which", return_value="/mock"), patch("assistants.subprocess.Popen") as run:
            proc = run.return_value.__enter__.return_value
            proc.returncode = 0
            proc.communicate.return_value = (json.dumps({"subtype":"success", "result":"ok"}).encode(), None)
            self.assertEqual(assistants.query("Claude", "--help"), "ok")
            self.assertNotIn("--help", run.call_args.args[0])
            self.assertTrue(proc.communicate.call_args.args[0].endswith(b"--help"))
            proc.returncode = 1
            proc.communicate.return_value = (b"Credit balance is too low", None)
            with self.assertRaisesRegex(ValueError, "残高"):
                assistants.query("Claude", "test")
            self.assertEqual(run.call_count, 2)


if __name__ == "__main__":
    unittest.main()
