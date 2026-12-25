"""One local, expiring decision per field. The transport never needs stored values."""
import json
import os
from http.client import HTTPConnection, HTTPException
from history import DIR, directory, recorder
import re
import secrets
import select
import socket
import time
import unicodedata

SOCKET = DIR / "confirm.sock"


def decide(port, client, host, field, record, expires, trust=False):
    if not trust and (not re.fullmatch(r"[a-z0-9.-]{1,40}", host) or not re.fullmatch(r"[一-龠ァ-ヶぁ-んー・（）A-Za-z]{1,13}", field)):
        return "ERROR"
    token = secrets.token_hex(16)
    deadline = time.monotonic() + 3  # initial READY timeout
    partial = b''
    heartbeat = False
    ping = 0
    command, separator = ("ASKTRUST", "|") if trust else ("ASKREG", " ")
    port.write(f"EVE {command} {token} {host}{separator}{field}\n".encode())
    record("SENT")
    ready = False
    try:
        while time.monotonic() < deadline:
            if client is not None and select.select([client], [], [], 0)[0]:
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
                deadline = time.monotonic() + (60.5 if trust else 45.5)  # allow delivery of device EXPIRE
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


TRUST_LABELS = {
    "money_out": "支払い", "payout_account": "受取口座", "identity": "本人確認",
    "personal": "本人情報", "signup": "登録", "send": "送信", "publish": "公開", "work": "下ごしらえ",
}


def trust_api(port, cookie, decision=None, owner=None):
    connection = HTTPConnection("127.0.0.1", port, timeout=2)
    headers = {"Origin": f"http://127.0.0.1:{port}", "Cookie": cookie}
    try:
        if decision is None:
            connection.request("GET", "/api/noah/trust", headers=headers)
        else:
            headers.update({"Content-Type": "application/json", "X-Rock-Owner-Scope": owner})
            connection.request("POST", "/api/noah/trust", json.dumps(decision), headers)
        response = connection.getresponse()
        if response.status != 200:
            if decision is not None:
                raise OSError("Decision not accepted")
            return {}
        return json.loads(response.read(192 * 1024 + 1))
    finally:
        connection.close()


def columns(text):
    return sum(2 if unicodedata.east_asian_width(c) in "WFA" else 1 for c in text)


def trust_lines(row):
    category, target = TRUST_LABELS.get(row.get("category")), row.get("target")
    if not category or not isinstance(target, str) or not target or not target.isprintable():
        return None
    amount = row.get("amountMinor")
    if amount is not None:
        currency = row.get("currency") or "円"
        if type(amount) is not int or amount < 0 or amount > 10**12 or not re.fullmatch(r"[A-Z]{3}|円", currency):
            return None
        if currency in ("JPY", "円"):
            category += f" {amount}円"
        else:
            category += f" {amount} {currency}最小単位"
    # Only glyphs the device font draws, and never the line separator.
    if not re.fullmatch(r"[ -{}~ぁ-んァ-ヶー一-龠々・（）、。]+", target):
        return None
    # The device shows each line once, 222 px wide. A line that would be cut is
    # never offered there, so a clipped destination cannot be approved.
    if len(category) + len(target) > 48 or max(columns(category), columns(target)) > 27:
        return None
    return category, target


def poll_trust(port, api_port, shown, api=trust_api, ask_device=decide, server=None):
    """Show at most one waiting request. Returns the seconds to leave before the next look.

    A pending registration on `server` takes the screen; the trust request stays waiting.
    """
    cookie = os.environ.get("NOAH_LOCAL_COOKIE")
    if not cookie:
        return 5
    try:
        data = api(api_port, cookie)
        if not isinstance(data, dict) or data.get("open") is not True:
            return 5
        owner, queue = data.get("ownerScope"), data.get("waiting")
        if not isinstance(owner, str) or not re.fullmatch(r"owner-v1:[a-f0-9]{64}", owner) or not isinstance(queue, list):
            return 5
        shown.intersection_update((owner, row.get("id")) for row in queue if isinstance(row, dict) and isinstance(row.get("id"), str))
        for row in queue:
            if not isinstance(row, dict):
                continue
            request_id, revision, expires = row.get("id"), row.get("revision"), row.get("expiresAt")
            if (not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_:-]{1,120}", request_id)
                    or type(revision) is not int or revision < 1 or type(expires) is not int
                    or expires <= time.time() * 1000 or (owner, request_id) in shown):
                continue
            lines = trust_lines(row)
            if not lines:
                continue
            answer = ask_device(port, server, *lines, lambda event: None, expires / 1000, trust=True)
            if answer in ("ALLOW", "DENY", "EXPIRE"):
                shown.add((owner, request_id))
            elif answer not in ("BUSY", "LATE", "CANCEL"):
                print("Trust prompt not shown:", answer, flush=True)
                return 60
            if answer in ("ALLOW", "DENY"):
                try:
                    if time.time() * 1000 >= expires:
                        raise OSError("Request expired")
                    api(api_port, cookie, {
                        "action": "decide", "requestId": request_id, "via": "device", "revision": revision,
                        "answer": "approve" if answer == "ALLOW" else "deny",
                    }, owner)
                except (OSError, ValueError, HTTPException):
                    # Still waiting in Noah: ask again on the next poll.
                    shown.discard((owner, request_id))
                    print("Trust answer not accepted", flush=True)
            # Nobody answered: leave the screen free for a while.
            return 60 if answer == "EXPIRE" else 5
    except (OSError, ValueError, TypeError, KeyError, HTTPException):
        pass
    return 5
