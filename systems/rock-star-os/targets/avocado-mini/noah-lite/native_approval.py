"""One Chrome Native Messaging request, restricted to the installed extension."""
import json
import socket
import struct
import sys
import time
from approvals import SOCKET
from history import recorder
import re


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    if not 1 <= size <= 512:
        return {}
    req = json.loads(sys.stdin.buffer.read(size))
    if set(req) != {"host", "field", "nonce"}:
        return {}
    if not re.fullmatch("[a-f0-9]{32}", req["nonce"]):
        return {}
    record = recorder(req)
    record("REQUEST")
    req["expires"] = time.time()+48
    try:
        with socket.socket(socket.AF_UNIX) as conn:
            conn.settimeout(49)
            conn.connect(str(SOCKET))
            conn.sendall(json.dumps(req).encode()+b"\n")
            response = json.loads(conn.makefile("rb").read(512))
            if response.get("nonce") != req["nonce"] or time.time() >= req["expires"]:
                record("LATE")
                return {}
            record("HOST_ALLOW" if response.get("allow") is True else "HOST_BLOCK")
            return response
    except (OSError, ValueError, AttributeError):
        record("OFFLINE")
        return {}


if __name__ == "__main__":
    try:
        result = read()
    except (OSError, TypeError, ValueError, struct.error):
        result = {}
    raw = json.dumps(result).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(raw))+raw)
