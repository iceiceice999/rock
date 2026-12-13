"""Append-only, device-local registration events. History never grants permission."""
from datetime import datetime
from pathlib import Path
import fcntl
import hashlib
import os
import re
import stat

DIR = Path.home() / "Library/Application Support/NoahCardputer"
LABELS = {
    "USB_ACTIVE": "確認中のUSB応答あり", "USB_TIMEOUT": "MacでUSB応答待ち時間切れ",
    "KEY_ENTER": "試験でEnter押下を検出", "KEY_B": "試験でB押下を検出",
    "REQUEST": "受付", "SENT": "端末へ送信", "READY": "確認画面を表示",
    "ALLOW": "Enterで許可", "DENY": "Bで却下", "EXPIRE": "時間切れ",
    "BUSY": "端末使用中", "CANCEL": "要求元が切断", "ERROR": "通信・照合エラー",
    "OFFLINE": "接続できず", "TONE_ERROR": "確認音エラー", "LATE": "期限後の応答",
    "HOST_ALLOW": "連携先が許可を受信", "HOST_BLOCK": "連携先が不許可を受信",
}


def directory():
    DIR.mkdir(mode=0o700, exist_ok=True, parents=True)
    if DIR.is_symlink() or DIR.stat().st_uid != os.getuid():
        raise PermissionError("Unexpected approval directory")
    DIR.chmod(0o700)
    return DIR


def recorder(req):
    # Correlate the transport stages without retaining the nonce, origin, or field.
    key = hashlib.sha256(req["nonce"].encode()).hexdigest()[:16]
    kind = "テスト" if req["host"] == "demo.example" else "登録"
    return lambda event: append(key, kind, event)


def append(key, kind, event, when=None):
    if not re.fullmatch("[a-f0-9]{16}", key) or kind not in ("テスト", "登録", "旧テスト"):
        raise ValueError("Invalid history tag")
    stamp = (when or datetime.now().astimezone()).isoformat(timespec="milliseconds")
    data = f"{stamp}\t{key}\t{kind}\t{event}\t{LABELS[event]}\n".encode()
    path = directory() / "approval-history.tsv"
    flags = os.O_APPEND | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(path, flags, 0o600), "ab", buffering=0) as file:
        fd = file.fileno()
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
            raise PermissionError("Unexpected history file")
        os.fchmod(fd, 0o600)
        fcntl.flock(fd, fcntl.LOCK_EX)
        if file.write(data) != len(data):
            raise OSError("History write failed")
        os.fsync(fd)


if __name__ == "__main__":
    from collections import deque
    path = directory() / "approval-history.tsv"
    print("直近の確認履歴（古い順・最大80行）")
    if path.is_file() and not path.is_symlink():
        with path.open(encoding="utf-8") as src:
            for line in deque(src, maxlen=80):
                parts = line.strip().split("\t")
                if len(parts) == 5:
                    stamp, key, kind, event, label = parts
                    print(stamp[:19].replace("T"," "), key[:8], kind, label)
    print("保存先", path)
