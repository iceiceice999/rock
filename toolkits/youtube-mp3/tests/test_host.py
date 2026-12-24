import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "mac"))
import host
import install

REQUEST = dict(id="Test__id123", mode="full", rate=128)
FFMPEG = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1"]


class FakeYoutubeDL:
    def __init__(self, options):
        self.options = options

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def extract_info(self, url):
        assert url == "https://www.youtube.com/watch?v=Test__id123"
        assert self.options["noplaylist"] and "cookiefile" not in self.options
        check = self.options["match_filter"]
        info = dict(id="Test__id123", title="../音声:テスト", availability="public")
        assert not check(info, incomplete=False)
        for change in (dict(is_live=True), dict(has_drm=True), dict(availability="private"), dict(id="other")):
            assert check(info | change, incomplete=False)
        subprocess.run(FFMPEG + [self.options["outtmpl"] % dict(ext="m4a")], check=True)
        return info


class HostTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dest = Path(temp.name)

    def test_convert_and_keep_existing(self):
        with patch.dict(sys.modules, yt_dlp=type("Module", (), {"YoutubeDL":FakeYoutubeDL})), patch.object(host,"send") as send:
            for rate in (128, 320):
                host.run(dict(REQUEST, rate=rate), self.dest)
                name = send.call_args.kwargs["saved"]
                self.assertEqual(name, "_音声_テスト" + ("" if rate == 128 else " (2)") + ".mp3")
                stream = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams",
                                                        "-of", "json", self.dest / name]))["streams"][0]
                self.assertEqual(stream["codec_name"], "mp3")
                self.assertEqual(int(stream["bit_rate"]), rate * 1000)
        self.assertEqual(len(list(self.dest.iterdir())), 2)

    def test_reject_untrusted_data_before_access(self):
        with patch.object(host, "public_audio") as fetch:
            for change in [dict(id="x/../../foo"), dict(id="https://bad"), dict(id="あ"*11),
                           dict(rate=192), dict(mode="exec"), dict(title=["a"])]:
                with self.subTest(change=change), self.assertRaises(host.Failure):
                    host.run(REQUEST | change, self.dest)
            fetch.assert_not_called()

    def test_invalid_and_aborted_recordings_leave_nothing(self):
        with patch.object(host, "send"):
            for item in [dict(audio="==="), dict(finish=True), dict(file="x"), EOFError()]:
                with patch.object(host, "receive", side_effect=[item]), self.assertRaises((host.Failure,EOFError,ValueError)):
                    host.run(dict(REQUEST, mode="record"), self.dest)
        self.assertFalse(list(self.dest.iterdir()))

    def test_size_limit_and_malformed_frames(self):
        for bad in [b"a", struct.pack("=I", 1024*1024), struct.pack("=I", 2) + b"[]"]:
            with patch.object(host.sys,"stdin") as stream:
                stream.buffer = io.BytesIO(bad)
                with self.assertRaises((host.Failure,struct.error)):
                    host.receive()

    def test_only_expected_extension_can_invoke(self):
        config = json.loads(install.register(self.dest, self.dest / "registry", sys.executable).read_text())
        self.assertEqual(config["allowed_origins"], [host.ORIGIN])
        run = subprocess.run([config["path"], "chrome-extension://other/"], capture_output=True)
        self.assertNotEqual(run.returncode, 0)
        self.assertEqual(run.stdout, b"")


if __name__ == "__main__":
    unittest.main()
