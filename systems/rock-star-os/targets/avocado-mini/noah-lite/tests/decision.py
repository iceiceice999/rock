from pathlib import Path
import sys
import socket
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import approvals
from speech import outcome


class Device:
    def __init__(self, reply):
        self.reply = reply
        self.lines = []

    def write(self, data):
        if data.startswith(b"EVE ASKREG "):
            token = data.split()[2]
            self.lines = [b"REG READY " + token + b" 1", b"REG " + self.reply + b" " + token]
            if self.reply == b"stale":
                self.lines[1] = b"REG ALLOW old-ticket"

    def read_until(self, *_):
        return self.lines.pop(0) + b"\n"


left, right = socket.socketpair()
with left, right:
    for answer in [b"ALLOW", b"DENY", b"EXPIRE", b"stale"]:
        assert approvals.ask(Device(answer), left, "demo.example", "口座番号") == (answer == b"ALLOW")
    assert not approvals.ask(Device(b"ALLOW"), left, "test\nhost", "氏名")
    right.close()
    assert not approvals.ask(Device(b"ALLOW"), left, "demo.example", "氏名")
assert "1234" not in outcome("answer", "銀行", "1234")
assert "青い海" in outcome("image", "青い海の画像を生成して", "")

# Exercise the actual native host across process restarts with isolated storage.
import json
import os
import secrets
import select
import struct
import subprocess
import tempfile
import history

with tempfile.TemporaryDirectory(dir="/tmp") as home:
    history.DIR = Path(home) / "Library/Application Support/NoahCardputer"
    approvals.SOCKET = history.DIR / "confirm.sock"
    path = history.DIR / "approval-history.tsv"
    with approvals.listen() as server:
        for reply, reason in [(b"ALLOW","ALLOW"), (b"DENY","DENY"), (b"EXPIRE","EXPIRE"),
                              (b"stale","ERROR"), (None,"BUSY")]:
            nonce = secrets.token_hex(16)
            data = json.dumps(dict(host="private.example", field="口座番号", nonce=nonce)).encode()
            with subprocess.Popen([sys.executable, "-E", "-s", str(Path(approvals.__file__).with_name("native_approval.py"))],
                                  env=dict(os.environ, HOME=home), stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
                proc.stdin.write(struct.pack("=I", len(data)) + data)
                proc.stdin.flush()
                assert select.select([server], [], [], 4)[0]
                approvals.poll(server, Device(reply), reply is not None)
                answer = json.loads(proc.communicate(timeout=5)[0][4:])
            allowed = reason == "ALLOW"
            assert answer == dict(nonce=nonce, allow=allowed, reason=reason)
            raw = path.read_text()
            assert all(value not in raw for value in (nonce, "private.example", "口座番号"))
            steps = ["REQUEST"] + (["SENT", "READY"] if reply else [])
            steps += [reason, "HOST_ALLOW" if allowed else "HOST_BLOCK"]
            rows = [line.split("\t") for line in raw.splitlines()[-len(steps):]]
            assert [r[3] for r in rows] == steps and len({r[1] for r in rows}) == 1
    assert len(raw.splitlines()) == 23
    assert path.stat().st_mode & 0o777 == 0o600

class SplitDevice(Device):
    def write(self, data):
        super().write(data)
        if data.startswith(b"EVE ASKREG "):
            token = data.split()[2]
            key = b"ENTER" if self.reply == b"ALLOW" else b"B"
            self.chunks = [self.lines[0] + b"\n", b"EVE READY 24 240 135 9 1\n",
                           b"REG KEY " + token + b" " + key + b"\n",
                           self.lines[1][:6], b"", self.lines[1][6:] + b"\n"]

    def read_until(self, *_):
        return self.chunks.pop(0)


left, right = socket.socketpair()
with left, right:
    for answer, key in [(b"ALLOW", "KEY_ENTER"), (b"DENY", "KEY_B")]:
        events = []
        assert approvals.ask(SplitDevice(answer), left, "demo.example", "氏名", events.append) == (answer == b"ALLOW")
        assert events == ["SENT", "READY", "USB_ACTIVE", key, answer.decode()]

assert outcome("answer", "挨拶して", "こんにちは。") == "こんにちは。"
assert outcome("code", "作って", "").count("。") == 2
assert "秘密" not in outcome("answer", "挨拶して", "秘密の暗証番号")

# An earlier ALLOW never carries over: a resent, expired or unanswered request is refused on its own row.
import itertools
import time
from types import SimpleNamespace


class SilentDevice(Device):
    def read_until(self, *_):
        return b""


with tempfile.TemporaryDirectory(dir="/tmp") as home:
    history.DIR = Path(home) / "Library/Application Support/NoahCardputer"
    approvals.SOCKET = history.DIR / "confirm.sock"
    request = dict(host="private.example", field="口座番号", nonce=secrets.token_hex(16), expires=time.time() + 40)
    clock = itertools.count()
    with approvals.listen() as server:
        for device, expires, reason in [(Device(b"ALLOW"), request["expires"], "ALLOW"),
                                        (Device(b"stale"), request["expires"], "ERROR"),
                                        (SilentDevice(b"ALLOW"), request["expires"], "USB_TIMEOUT"),
                                        (Device(b"ALLOW"), time.time() - 1, "EXPIRE")]:
            if reason == "USB_TIMEOUT":
                approvals.time = SimpleNamespace(time=time.time, monotonic=lambda: next(clock))
            with socket.socket(socket.AF_UNIX) as client:
                client.settimeout(5)
                client.connect(str(approvals.SOCKET))
                client.sendall(json.dumps(dict(request, expires=expires)).encode() + b"\n")
                approvals.poll(server, device, True)
                raw = client.makefile("rb").read()
            approvals.time = time
            # An expired request gets no answer at all, and the device is never asked.
            assert (json.loads(raw)["allow"] if raw else None) == {"ALLOW": True, "EXPIRE": None}.get(reason, False)
            assert reason != "EXPIRE" or device.lines == []
    events = [line.split("\t")[3] for line in (history.DIR / "approval-history.tsv").read_text().splitlines()]
    assert [e for e in events if e not in ("SENT", "READY")] == ["ALLOW", "ERROR", "USB_TIMEOUT", "EXPIRE"]
