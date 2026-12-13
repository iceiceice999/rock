"""Ask the connected device about fictitious fields. Never open a website or enter values."""
import json
import secrets
import struct
import subprocess
import time
from approvals import DIR
from history import LABELS

for field, key in [("口座番号", "Enter"), ("本人確認", "B")]:
    print(f"テスト用 demo.example の「{field}」で {key} を押してください。", flush=True)
    nonce = secrets.token_hex(16)
    request = json.dumps(dict(host="demo.example", field=field, nonce=nonce)).encode()
    reply = subprocess.check_output([str(DIR / "noah-approval")],
                                    input=struct.pack("=I", len(request)) + request, timeout=52)
    answer = json.loads(reply[4:])
    if answer.get("nonce") != nonce:
        print("接続を確認してください。")
        break
    print(LABELS.get(answer.get("reason"), "結果不明"), flush=True)
    expected = "ALLOW" if key == "Enter" else "DENY"
    if answer.get("reason") != expected or answer.get("allow") is not (key == "Enter"):
        print("予定の操作を確認できなかったため試験を停止します。再試験は最初から行ってください。")
        break
    time.sleep(2)
