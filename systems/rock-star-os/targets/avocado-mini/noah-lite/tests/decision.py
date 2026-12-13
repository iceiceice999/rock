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
        return self.lines.pop(0)


left, right = socket.socketpair()
with left, right:
    for answer in [b"ALLOW", b"DENY", b"EXPIRE", b"stale"]:
        assert approvals.ask(Device(answer), left, "demo.example", "口座番号") == (answer == b"ALLOW")
    assert not approvals.ask(Device(b"ALLOW"), left, "test\nhost", "氏名")
    right.close()
    assert not approvals.ask(Device(b"ALLOW"), left, "demo.example", "氏名")
assert "1234" not in outcome("answer", "銀行", "1234")
assert "青い海" in outcome("image", "青い海の画像を生成して", "")
