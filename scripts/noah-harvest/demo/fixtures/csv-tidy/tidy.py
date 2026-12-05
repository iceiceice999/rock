"""CSV 整形エージェント。空行を除き、列数をヘッダに合わせる。外部送信なし。"""

import csv
import io


def tidy(csv_text: str) -> str:
    rows = [r for r in csv.reader(io.StringIO(csv_text)) if any(c.strip() for c in r)]
    if not rows:
        return ""
    width = len(rows[0])
    fixed = [(r + [""] * width)[:width] for r in rows]
    out = io.StringIO()
    csv.writer(out).writerows(fixed)
    return out.getvalue()
