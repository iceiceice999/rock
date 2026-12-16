#!/usr/bin/env python3
"""A private, append-only by default, plain-text notebook for the Cardputer."""
import fcntl
import os
from pathlib import Path
import re
import sys
from datetime import datetime

ROOT = Path.home() / "Documents" / "Eve-Cardputer"
TITLE = "mii-制作記録.txt"


def snapshot(history):
    entries = []
    day = None
    for line in history.splitlines():
        if line.startswith("## 20"):
            day = line.split()[1]
        if not re.match(r"^\| [0-9]{3,} \| ", line):
            continue
        n, area, status, action, result, source = line.strip("|").split(" | ")
        assert day and int(n) == len(entries) + 1
        source = source.strip().split("](")[0].lstrip("[")
        entries.append(f"【{n.strip()}】{day}　{area}　{status}\n"
                       f"　{action}\n　{result}\n　根拠　{source}\n")
    if not entries:
        raise ValueError("制作記録の行がありません。")
    return ("mii　制作記録　　Cardputer ADV と Mac\n\n"
            "Gitの記録と実機での観測を作業日ごとにまとめた控えです。日付は日本時間。\n"
            "「目視・聴取」は操作した人の報告。「実測」は実機記録あり。「模擬」「隔離試験」は試験環境の結果です。\n"
            "Mii-Log.command を開くと末尾に手元の記録を追加できます。追加分をGitに送る処理はありません。\n"
            "Wi-Fiの名前や鍵、声の特徴、個人情報は書かないでください。\n\n"
            + "\n".join(entries))


def initialize(folder, source):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    body = snapshot(source.read_text(encoding="utf-8"))
    target = folder / TITLE
    with target.open("x", encoding="utf-8") as out:
        out.write(body)
    return target


def append(path, action, result, next_step):
    fd = os.open(path, os.O_RDWR | os.O_APPEND | os.O_NOFOLLOW)
    with os.fdopen(fd, "a+", encoding="utf-8") as out:
        fcntl.flock(fd, fcntl.LOCK_EX)
        out.seek(0)
        ids = re.findall(r"^【(\d+)】", out.read(), re.M)
        if not ids:
            raise ValueError("制作記録に番号がありません。")
        number = max(map(int, ids)) + 1
        timestamp = datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %z")
        entry = f"\n【{number:03d}】{timestamp}　手元の記録\n　{action}\n　{result}\n"
        if next_step:
            entry += f"　次に試すこと　{next_step}\n"
        out.write(entry)
        out.flush()
        os.fsync(fd)
        return number


def main():
    os.umask(0o077)
    path = ROOT / TITLE
    if not path.exists():
        path = initialize(ROOT, Path(__file__).with_name("build-log.md"))
        print("制作記録を作りました。", path)
    if sys.argv[1:] == ["--init"]:
        return
    print("mii　制作記録を1件追加します。Wi-Fiの鍵や個人情報は入力しないでください。")
    action = input("試したこと（空欄で中止） > ").strip()
    if not action:
        return
    result = input("結果・困ったこと（空欄で中止） > ").strip()
    if not result:
        return
    next_step = input("次に試すこと（省略可） > ").strip()
    number = append(path, action, result, next_step)
    print(f"記録 {number:03d} を保存しました。", path)


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\n記録を中止しました。")
