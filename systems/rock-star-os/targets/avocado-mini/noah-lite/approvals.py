"""One local, expiring decision per field. The transport never needs stored values."""
import json
import os
from pathlib import Path
import re
import secrets
import select
import socket
import time

DIR = Path.home() / "Library/Application Support/NoahCardputer"
SOCKET = DIR / "confirm.sock"


def ask(port, client, host, field):
    if not re.fullmatch(r"[a-z0-9.-]{1,40}", host) or not re.fullmatch(r"[一-龠ァ-ヶぁ-んー・（）A-Za-z]{1,13}", field):
        return False
    token = secrets.token_hex(16)
    deadline = time.monotonic() + 45
    ping = 0
    port.write(f"EVE ASKREG {token} {host} {field}\n".encode())
    ready = False
    try:
        while time.monotonic() < deadline:
            if select.select([client], [], [], 0)[0]:
                return False
            if time.monotonic() - ping > 1:
                port.write(b"EVE PING\n")
                ping = time.monotonic()
            line = port.read_until(b"\n", 192).strip().split()
            if line[:1] != [b"REG"]:
                continue
            if len(line) < 3 or line[2] != token.encode():
                return False
            if line[1] == b"READY":
                ready = line[3:] == [b"1"]
                print("Approval alert, tone accepted:", ready, flush=True)
                if not ready:
                    return False
            else:
                return ready and line[1] == b"ALLOW" and time.monotonic() < deadline
        return False
    finally:
        port.write(f"EVE CANCELREG {token}\n".encode())


def listen():
    DIR.mkdir(mode=0o700, exist_ok=True, parents=True)
    if DIR.is_symlink() or DIR.stat().st_uid != os.getuid():
        raise PermissionError("Unexpected approval directory")
    DIR.chmod(0o700)
    SOCKET.unlink(missing_ok=True)
    server = socket.socket(socket.AF_UNIX)
    server.bind(str(SOCKET))
    server.listen(1)
    server.setblocking(False)
    return server


def poll(server, port, available):
    if not select.select([server], [], [], 0)[0]:
        return
    client, _ = server.accept()
    with client:
        client.settimeout(0.4)
        try:
            req = json.loads(client.makefile("rb").readline(512))
            if set(req) != {"host", "field", "nonce", "expires"}:
                return
            if not 0 < req["expires"]-time.time() <= 50 or not re.fullmatch("[a-f0-9]{32}", req["nonce"]):
                return
            ok = available and ask(port, client, req["host"], req["field"])
            allowed = bool(ok and time.time() < req["expires"])
            print("Registration", "allowed" if allowed else "denied", flush=True)
            client.sendall(json.dumps({"nonce":req["nonce"],"allow":allowed}).encode())
        except (OSError, ValueError, TypeError, KeyError):
            return
