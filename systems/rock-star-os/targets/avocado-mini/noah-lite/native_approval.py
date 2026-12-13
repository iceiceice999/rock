"""One Chrome Native Messaging request, restricted to the installed extension."""
import json
import socket
import struct
import sys
import time
from approvals import SOCKET


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    if not 1 <= size <= 512:
        return {}
    req = json.loads(sys.stdin.buffer.read(size))
    if set(req) != {"host", "field", "nonce"}:
        return {}
    req["expires"] = time.time()+48
    with socket.socket(socket.AF_UNIX) as conn:
        conn.settimeout(49)
        conn.connect(str(SOCKET))
        conn.sendall(json.dumps(req).encode()+b"\n")
        return json.loads(conn.makefile("rb").read(512))


if __name__ == "__main__":
    try:
        result = read()
    except (OSError, TypeError, ValueError, struct.error):
        result = {}
    raw = json.dumps(result).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(raw))+raw)
