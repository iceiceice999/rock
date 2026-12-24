"""No microphone or trained weights needed. All vectors and devices are fixtures."""
import contextlib
import io
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import eve_speaker as es
import speaker_session as ui


class SpeakerTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.profile = es.Profile(self.root)
        rng = np.random.default_rng(84)
        v = rng.normal(size=es.DIM)
        self.owner = [v + rng.normal(0,.4,es.DIM) for _ in range(4)]
        self.other = rng.normal(size=es.DIM)

    def test_reject(self):
        for pcm in [b'', bytes(64501), bytes(120000), b'\xff\x7f'*90000]:
            with self.assertRaises(es.Retry):
                es.speech(pcm)
        for v in [np.zeros(256), np.full(256,np.nan), np.ones(257)]:
            with self.assertRaises(es.Retry):
                es.unit(v)

    def test_only_centroid_after_three(self):
        self.assertRaises(ValueError,self.profile.compare,self.owner[0])
        for n in range(2):
            self.profile.enroll(self.owner[n])
            self.assertFalse(self.profile.path.exists())
        for bad in [self.other,self.owner[1]]:
            self.assertRaises(es.Retry,self.profile.enroll,bad)
        self.assertEqual(len(self.profile.pending),2)
        self.profile.enroll(self.owner[2])
        self.assertFalse(self.profile.pending)
        p = es.Profile(self.root)
        before = p.path.read_bytes()
        self.assertEqual(len(before),1088)
        self.assertEqual(stat.S_IMODE(os.stat(p.path).st_mode),0o600)
        self.assertEqual(p.compare(self.owner[3])[0],"match")
        self.assertEqual(p.compare(self.other)[0],"different")
        self.assertRaises(ValueError,p.enroll,self.other)
        self.assertEqual(before,p.path.read_bytes())
        p.path.write_bytes(before[:-1]+bytes([before[-1]^1]))
        self.assertRaises(ValueError,es.Profile,self.root)

    def test_boundaries(self):
        self.assertEqual(es.classify(.5),"match")
        for score in [.32,.49,float('nan')]:
            self.assertEqual(es.classify(score),"uncertain")
        self.assertEqual(es.classify(.2),"different")

    def test_serial(self):
        class Port:
            def __init__(self):
                self.sent=[]
                self.ops=iter([b'EVE READY 24 240 135 0 1',b'EVE BUILD',
                               b'EVE START',b'EVE PCM',b'EVE END',b'EVE CANCEL',b'EVE BUILD',
                               b'EVE START',b'EVE PCM',b'EVE END',b'EVE BUILD',b'EVE BUILD'])
            def write(self,line):
                self.sent.append(line)
            def read_until(self,*args):
                return next(self.ops) + b"\n"
            def read(self,n):
                return bytes(n)
        trial = ui.Trial(self.profile,lambda data:self.owner[0])
        port=Port()
        with patch.object(ui,'display'),contextlib.redirect_stdout(io.StringIO()):
            self.assertRaises(StopIteration,ui.interact,port,trial)
        self.assertEqual(len(self.profile.pending),1)
        self.assertIsNone(trial.pending)
        self.assertFalse(self.profile.path.exists())
        self.assertEqual(len([x for x in port.sent if x.startswith(b'EVE ASK ')]),2)

    def test_confirmation_never_updates_registered_owner(self):
        for v in self.owner[:3]:
            self.profile.enroll(v)
        before = self.profile.path.read_bytes()
        vectors = iter([self.other, self.owner[3]])
        class Probes:
            def verify(self, owner, pcm):
                v = es.unit(next(vectors))
                return es.consensus(owner, v, v, v)
        trial = ui.Trial(self.profile, Probes())
        with contextlib.redirect_stdout(io.StringIO()):
            for title in ["別の声に近い", "登録者に近い"]:
                self.assertEqual(trial.ask(b"sample"), "今回の声を照合する")
                self.assertIsInstance(trial.pending[1][1], float)
                self.assertEqual(trial.confirm()[0], title)
                self.assertIsNone(trial.pending)
                self.assertEqual(self.profile.path.read_bytes(), before)
        self.assertEqual(list(self.root.iterdir()), [self.profile.path])

    def test_invalid_profile_permissions(self):
        for v in self.owner[:3]:
            self.profile.enroll(v)
        self.profile.path.chmod(0o644)
        self.assertRaises(PermissionError, es.Profile, self.root)
        self.profile.path.chmod(0o600)
        self.root.chmod(0o755)
        self.assertRaises(PermissionError, es.Profile, self.root)

    def test_fragmented_display_acknowledgement(self):
        class Port:
            def __init__(self):
                self.received = bytearray()
                self.chunks = []
            def write(self, raw):
                op, *args = raw.strip().split()[1:]
                if op == b'PING':
                    return
                if op == b'FRAME':
                    self.received.clear()
                if op == b'PIX':
                    self.received.extend(bytes.fromhex(args[0].decode()))
                reply = b'RX %d' % len(self.received)
                if op == b'SHOW':
                    reply = b'SHOWN %08x' % ui.zlib.crc32(self.received)
                self.chunks.extend([b'EVE ', reply, b'\r\n'])
            def read_until(self, *args):
                return self.chunks.pop(0)
        port = Port()
        frame = b'\x01\xab' * (240*135)
        with patch.object(ui, 'raster', return_value=frame), patch.object(ui, 'card'), \
                patch.object(ui, 'status') as log:
            ui.display(port, ())
            self.assertEqual(port.received, frame)
            log.assert_called_once_with("SHOWN", 64800, "%08x" % ui.zlib.crc32(frame))


    def test_journal_keeps_steps_not_voice_or_decisions(self):
        journal = self.root / "steps.md"
        ui.record_event(journal, ("ENROLLED", 3))
        ui.record_event(journal, ("RESULT", 1, "different", .124))
        ui.record_event(journal, ("EVE PCM", "not a real voice"))
        text = journal.read_text()
        self.assertEqual(len(text.splitlines()), 2)
        self.assertIn("見本を登録（3回目）", text)
        self.assertIn("照合を確定（1回目）", text)
        for private in ("different", "not a real voice", "0.124"):
            self.assertNotIn(private, text)
        self.assertEqual(stat.S_IMODE(journal.stat().st_mode), 0o600)

    def test_partial_frame_failure_only_restarts_frame(self):
        class Port:
            def __init__(self):
                self.cmds = []
                self.replies = iter([b'EVE RX 0\n', b'EVE BAD\n',
                                     b'EVE RX 0\n', b'EVE RX 80\n',
                                     b'EVE SHOWN %08x\n' % ui.zlib.crc32(bytes(80))])
            def write(self, raw):
                self.cmds.append(raw.split()[1])
            def read_until(self, *args):
                return next(self.replies)
        port = Port()
        with patch.object(ui, 'raster', return_value=bytes(80)), patch.object(ui, 'card'), \
                patch.object(ui, 'status') as log:
            ui.display(port, ())
            self.assertEqual(port.cmds, [b'FRAME', b'PIX', b'FRAME', b'PIX', b'SHOW'])
            self.assertEqual(log.call_args[0][0], "SHOWN")


    def test_disagreement_overrides_full_verdict(self):
        a, b = np.eye(es.DIM, dtype=np.float32)[:2]
        for first, last in [(a, b), (b, a)]:
            for whole in (a, b):
                self.assertEqual(es.consensus(a, whole, first, last)[0], "uncertain")
        mid = .45*a + np.sqrt(1 - .45**2)*b
        self.assertEqual(es.consensus(a, a, a, mid)[0], "uncertain")
        self.assertEqual(es.consensus(a, b, mid, b)[0], "uncertain")
        self.assertEqual(es.consensus(a, a, a, a)[0], "match")
        self.assertEqual(es.consensus(a, b, b, b)[0], "different")

    def test_split_uses_active_frames(self):
        rng = np.random.default_rng(35)
        voice = rng.normal(0, 1400, es.RATE * 3).astype("<i2").tobytes()
        sound = bytes(32000) + voice + bytes(80000)
        all_, left, right = es.speech(sound, split=True)
        np.testing.assert_array_equal(all_, np.concatenate((left, right)))
        self.assertLess(abs(len(left)-len(right)), 641)
        with self.assertRaisesRegex(es.Retry, "short"):
            es.speech(bytes(32000)+voice[:64000]+bytes(32000), split=True)

    def test_partial_serial_lines_and_invalid_confirmation(self):
        from unittest.mock import Mock
        port = Mock()
        port.read_until.side_effect = [b'EVE RE', b'ADY 24 240 135 0 1\n', b'EVE ST', b'ART\n',
            b'EVE PCM\n', b'EVE END\n', b'EVE READY 24 240 135 0 1\n', b'EVE BUILD\n']
        port.read.return_value = bytes(1600)
        trial = ui.Trial(self.profile, lambda _: self.owner[0])
        with patch.object(ui, 'display'), contextlib.redirect_stdout(io.StringIO()):
            self.assertRaises(StopIteration, ui.interact, port, trial)
        self.assertTrue(any(args[0][0].startswith(b"EVE ASK ") for args in port.write.call_args_list))
        self.assertIsNone(trial.pending)
        self.assertFalse(self.profile.pending)


if __name__=='__main__':
    unittest.main()
