"""One local, expiring decision per field. The transport never needs stored values."""
import json
from history import DIR, directory, recorder
import re
import secrets
import select
import socket
import time

SOCKET = DIR / "confirm.sock"


def decide(port, client, host, field, record, expires):
    if not re.fullmatch(r"[a-z0-9.-]{1,40}", host) or not re.fullmatch(r"[一-龠ァ-ヶぁ-んー・（）A-Za-z]{1,13}", field):
        return "ERROR"
    token = secrets.token_hex(16)
    deadline = time.monotonic() + 3  # initial READY timeout
    partial = b''
    heartbeat = False
    ping = 0
    port.write(f"EVE ASKREG {token} {host} {field}\n".encode())
    record("SENT")
    ready = False
    try:
        while time.monotonic() < deadline:
            if select.select([client], [], [], 0)[0]:
                return "CANCEL"
            if time.monotonic() - ping > 1:
                port.write(b"EVE PING\n")
                ping = time.monotonic()
            partial += port.read_until(b"\n", 192 - len(partial))
            if not partial.endswith(b"\n"):
                if len(partial) >= 192:
                    return "ERROR"
                continue
            line = partial.split()
            partial = b""
            if ready and not heartbeat and line[:2] == [b"EVE", b"READY"] and line[5:6] == [b"9"]:
                heartbeat = True
                record("USB_ACTIVE")
            if line[:1] != [b"REG"]:
                continue
            if line == [b"REG", b"BUSY"]:
                return "BUSY"
            if len(line) < 3 or line[2] != token.encode():
                return "ERROR"
            if line[1] == b"READY":
                if ready or line[3:] != [b"1"]:
                    return "TONE_ERROR"
                ready = True
                deadline = time.monotonic() + 45.5  # allow delivery of device EXPIRE
                record("READY")
            elif ready and host == "demo.example" and line[1] == b"KEY" and line[3:] in ([b"ENTER"], [b"B"]):
                record("KEY_" + line[3].decode())
            elif ready and len(line) == 3 and line[1] in (b"ALLOW", b"DENY", b"EXPIRE"):
                if line[1] != b"EXPIRE" and (time.monotonic() >= deadline - 0.5 or time.time() >= expires):
                    return "LATE"
                return line[1].decode()
            else:
                return "ERROR"
        return "USB_TIMEOUT"
    finally:
        port.write(f"EVE CANCELREG {token}\n".encode())


def ask(port, client, host, field, record=lambda event: None, expires=float("inf")):
    result = decide(port, client, host, field, record, expires)
    record(result)
    return result == "ALLOW"


def listen():
    directory()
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
        record = None
        try:
            req = json.loads(client.makefile("rb").readline(512))
            if set(req) != {"host", "field", "nonce", "expires"}:
                return
            if not re.fullmatch("[a-f0-9]{32}", req["nonce"]):
                return
            record = recorder(req)
            if not 0 < req["expires"]-time.time() <= 50:
                record("EXPIRE")
                return
            if not available:
                record("BUSY")
                result = "BUSY"
            else:
                result = decide(port, client, req["host"], req["field"], record, req["expires"])
                record(result)
            allowed = result == "ALLOW" and time.time() < req["expires"]
            if not allowed and result == "ALLOW":
                result = "LATE"
                record(result)
            client.sendall(json.dumps({"nonce":req["nonce"], "allow":allowed, "reason":result}).encode())
            print("Registration", result, flush=True)
        except (OSError, ValueError, TypeError, KeyError):
            if record:
                try:
                    record("ERROR")
                except OSError:
                    pass
