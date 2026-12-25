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


# The same queue supplies the owner and revision. A timeout never submits a decision.
import os
import time
import approvals

os.environ["NOAH_LOCAL_COOKIE"] = "synthetic"
owner = "owner-v1:" + "b" * 64
row = {"id": "request-one", "revision": 4, "category": "money_out", "target": "sample.test",
       "amountMinor": 123, "currency": "JPY", "expiresAt": int(time.time() * 1000) + 5000}
decisions = []


def api(port, cookie, decision=None, scope=None):
    assert port == 8123 and cookie == "synthetic"
    if decision is None:
        return {"open": True, "ownerScope": owner, "waiting": [row]}
    decisions.append((decision, scope))


def ask(port, client, first, second, record, expires, trust):
    assert client is None and trust and expires > time.time()
    assert (first, second) == ("支払い 123円", "sample.test")
    return "ALLOW"


seen = set()
approvals.poll_trust(None, 8123, seen, api, lambda *args, **kwargs: "EXPIRE")
assert not decisions
approvals.poll_trust(None, 8123, seen, api, ask)
assert not decisions
approvals.poll_trust(None, 8123, set(), api, ask)
assert decisions == [({"action": "decide", "requestId": "request-one", "via": "device",
                      "revision": 4, "answer": "approve"}, owner)]

# A rejected or lost answer is not treated as delivered: the same request is asked again.
def refused(port, cookie, decision=None, scope=None):
    if decision is None:
        return {"open": True, "ownerScope": owner, "waiting": [row]}
    raise OSError("409")


for answer in ("ALLOW", "DENY"):
    seen = set()
    approvals.poll_trust(None, 8123, seen, refused, lambda *args, **kwargs: answer)
    assert not seen
approvals.poll_trust(None, 8123, seen, api, lambda *args, **kwargs: "LATE")
assert not seen and len(decisions) == 1

# A line the 222 px screen would cut is left for the Noah screen, and does not block the queue.
row["amountMinor"] = None
row["target"] = "a" * 27
assert approvals.trust_lines(row) == ("支払い", "a" * 27)
for target in ("한국", "a|b", "a" * 28, "漢" * 14, "sample\ttest", "sample\u202etest"):
    assert approvals.trust_lines({**row, "target": target}) is None
long = {**row, "id": "request-long", "target": "a" * 28}
short = {**row, "id": "request-short", "target": "sample.test"}
asked = []
approvals.poll_trust(None, 8123, set(),
                     lambda *args: {"open": True, "ownerScope": owner, "waiting": [long, short]},
                     lambda port, client, first, second, *rest, **kwargs: asked.append(second) or "EXPIRE")
assert asked == ["sample.test"]

# The local HTTP helper: a refused read is empty, a refused decision is an error, and the cookie stays in the header.
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

requests = []


class Refuse(BaseHTTPRequestHandler):
    def do_GET(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        requests.append((self.command, self.path, self.headers["Cookie"], self.headers["X-Rock-Owner-Scope"], body))
        self.send_response(409)
        self.end_headers()

    do_POST = do_GET

    def log_message(self, *args):
        pass


web = HTTPServer(("127.0.0.1", 0), Refuse)
threading.Thread(target=web.serve_forever, daemon=True).start()
assert approvals.trust_api(web.server_port, "synthetic") == {}
try:
    approvals.trust_api(web.server_port, "synthetic", {"action": "decide"}, owner)
    raise AssertionError("A refused decision must fail")
except OSError:
    pass
web.shutdown()
assert [r[:4] for r in requests] == [("GET", "/api/noah/trust", "synthetic", None),
                                     ("POST", "/api/noah/trust", "synthetic", owner)]
assert all(b"synthetic" not in r[4] for r in requests)

# The real prompt line must pass the firmware's receiver: one line, no control bytes, under its 224 byte buffer.
class Prompt:
    def __init__(self, answer):
        self.answer, self.sent, self.queue = answer, [], []

    def write(self, data):
        self.sent.append(data)
        if data.startswith(b"EVE ASKTRUST "):
            token = data.split()[2]
            self.queue = [b"REG READY " + token + b" 1\n", b"REG " + self.answer + b" " + token + b"\n"]

    def read_until(self, *args):
        return self.queue.pop(0) if self.queue else b""


future = time.time() + 600
for answer in (b"ALLOW", b"DENY", b"EXPIRE"):
    device = Prompt(answer)
    assert approvals.decide(device, None, "支払い 123円", "漢" * 13, lambda event: None, future, trust=True) == answer.decode()
    line = device.sent[0]
    assert line.endswith(b"\n") and len(line) < 224 and all(c >= 32 and c != 127 for c in line[:-1])
    head, field = line[:-1].decode().split("|")
    assert field == "漢" * 13 and head.split(" ", 3)[3] == "支払い 123円"
firmware = (Path(__file__).resolve().parents[1] / "src" / "panel.h").read_text()
assert "strchr(host, trust ? '|' : ' ')" in firmware

# An unanswered request leaves the screen free; a failed prompt is tried again later; a registration goes first.
waiting = {**short, "expiresAt": int(future * 1000)}
listing = lambda *args: {"open": True, "ownerScope": owner, "waiting": [waiting]}
for answer, wait, kept in (("EXPIRE", 60, True), ("USB_TIMEOUT", 60, False), ("TONE_ERROR", 60, False),
                           ("BUSY", 5, False), ("CANCEL", 5, False)):
    seen = set()
    assert approvals.poll_trust(None, 8123, seen, listing, lambda *args, **kwargs: answer) == wait
    assert bool(seen) == kept
import socket
left, right = socket.socketpair()
with left, right:
    right.send(b"x")
    assert approvals.poll_trust(Prompt(b"ALLOW"), 8123, set(), listing, server=left) == 5

# Only a created agent is announced as one, whatever the words of an ordinary answer are.
for result, expected, voice in ((eve.Created("つくった: 整える係"), "EVE SAVED つくった: 整える係\n", "エージェントを作りました。"),
                                ("つくった: a\nEVE FAIL", "EVE SAVED\n", "つくった: a\nEVE FAIL")):
    class Maker(Pool):
        def submit(self, fn, *args):
            future_result = super().submit(fn, *args)
            if fn == eve.generate:
                future_result = Future()
                future_result.set_result(("", result))
            return future_result

    peer = Peer([b"EVE READY 24 240 135 0 1", b"EVE START", *([b"EVE PCM"] * 12), b"EVE END",
                 b"EVE READY 24 240 135 3 1", b"EVE BUILD", b"EVE READY 24 240 135 4 1"])
    try:
        eve.session(peer, Maker())
    except StopIteration:
        pass
    assert expected.encode() in peer.sent and spoken[-1] == voice
    assert b"EVE FAIL" not in b"".join(peer.sent)
