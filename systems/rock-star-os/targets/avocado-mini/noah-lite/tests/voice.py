"""A fake serial peer exercises the same Eve session without using a microphone."""
from concurrent.futures import Future
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import eve


spoken = []
eve.speak = lambda port, text: spoken.append(text)


class Pool:
    def __init__(self):
        self.calls = []

    def submit(self, fn, *args):
        self.calls.append((fn, args))
        result = Future()
        result.set_result("カウンター" if fn == eve.transcribe else ("<html></html>", "完了"))
        return result


class Peer:
    def __init__(self, commands):
        self.commands = iter(commands)
        self.sent = []

    def write(self, data):
        self.sent.append(data)

    def read(self, n):
        return bytes(n)

    def read_until(self, *args):
        return next(self.commands)


def exercise(last):
    peer = Peer([b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END", last, b"EVE BUILD"])
    pool = Pool()
    try:
        eve.session(peer, pool)
    except StopIteration:
        pass
    assert "EVE ASK カウンター\n".encode() in peer.sent
    assert len(pool.calls[0][1][0]) == 19200
    if last == b"EVE CANCEL":
        assert len(pool.calls) == 1
    else:
        assert len(pool.calls) == 2 and pool.calls[1][0] == eve.generate
        assert b"EVE SAVED\n" in peer.sent


exercise(b"EVE CANCEL")
exercise(b"EVE BUILD")

assert spoken == ["完了"]

# On reconnect a lost acknowledgement must not create a second result file.
import tempfile
with tempfile.TemporaryDirectory() as directory:
    eve.ROOT = Path(directory)
    for _ in range(2):
        peer = Peer([b'EVE READY 24 240 135 0 1', b'RESULT a1234567 1 15 12 1200 75 85 79 0'])
        try:
            eve.session(peer, Pool())
        except StopIteration:
            pass
        assert b'LOCAL PULL\n' in peer.sent
        assert b'LOCAL ACK a1234567 1\n' in peer.sent
    assert len(list(eve.ROOT.rglob('*.json'))) == 1
