import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from work_report import snapshot, report
from work_relay import deliver


class Device:
    def __init__(self, bad_id=False):
        self.bad_id = bad_id

    def reset_input_buffer(self):
        self.lines = []

    def write(self, cmd):
        if cmd == b'WORK STATE\n':
            self.lines.append(b'WORK STATE 1 1 1 OK 2 40 5 5 0 0 UNVERIFIED\n')
        elif cmd == b'WORK LEAD dev 456 50000 5 8 1800000000\n':
            self.lines.append(b'WORK RECEIVED 123 REVIEW\n' if self.bad_id else b'WORK RECEIVED 456 REVIEW\n')
        elif cmd == b'WORK LIST\n':
            self.lines.extend([b'WORK ROW 0 1 123 copy SKIP 30000 15 2 1800000000 3500 1220 0\n',
                               b'WORK ROW 7 5 0 social DRAFT 0 0 0 0 3500 1220 1\n',
                               b'WORK END\n'])
        elif cmd == b'WORK GET 0\n':
            self.lines.append(b'WORK TEXT 1 4142\n')
        elif cmd == b'WORK GET 7\n':
            self.lines.append(b'WORK TEXT 1 4344\n' if self.bad_id else b'WORK TEXT 5 4344\n')
        else:
            raise ValueError(cmd)

    def read_until(self, *_):
        return self.lines.pop(0)


class ReportTest(unittest.TestCase):
    def test_usb_relay(self):
        fields = 'dev 456 50000 5 8 1800000000'.split()
        self.assertEqual(deliver(Device(), fields), 'REVIEW')
        with self.assertRaises(ValueError):
            deliver(Device(True), fields)
        with self.assertRaises(ValueError):
            deliver(Device(), fields + ['WORK OFF'])

    def test_report(self):
        data = snapshot(Device())
        self.assertIsNone(data['received_yen'])
        self.assertTrue(data['rows'][0]['usb_idle'])
        text = report(data)
        for token in ['入金 未照合','見送り','https://coconala.com/requests/123','作例','下書き','CD','1,220円']:
            self.assertIn(token, text)
        self.assertNotIn('/requests/0', text)

    def test_no_mixed_drafts(self):
        with self.assertRaisesRegex(ValueError,'changed'):
            snapshot(Device(True))


if __name__=='__main__':
    unittest.main()
