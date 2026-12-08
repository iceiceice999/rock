"""evaluate.py の結果を組み合わせて、「群れ」と「大きい 1 体」を比べる表を作る。

段階的な引き上げ（cascade）: 専門家の自信が閾値より低い問いだけ、大きい 1 体に回し直す。
大きい 1 体の答えは general の結果をそのまま使う（同じ問いを本当に回した結果）。

使い方:
  python swarm_report.py --eval-dir work/eve-swarm/eval --runs work/eve-swarm/runs --out work/eve-swarm/report.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

DOMAINS = ["math", "ja_common", "medical"]


def load(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    return {r["id"]: r for r in (json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip())}


def accuracy(rows: list[dict]) -> float | None:
    return round(sum(r["correct"] for r in rows) / len(rows), 4) if rows else None


def summarize(name: str, rows: dict[str, dict]) -> dict:
    out = {"name": name, "n": len(rows)}
    per = {}
    for d in DOMAINS:
        sel = [r for r in rows.values() if r["domain"] == d]
        per[d] = {"n": len(sel), "accuracy": accuracy(sel), "seconds_mean": round(sum(r["seconds"] for r in sel) / len(sel), 3) if sel else None}
    out["per_domain"] = per
    accs = [v["accuracy"] for v in per.values() if v["accuracy"] is not None]
    out["macro_accuracy"] = round(sum(accs) / len(accs), 4) if accs else None
    out["seconds_total"] = round(sum(r["seconds"] for r in rows.values()), 1)
    return out


def cascade(swarm: dict[str, dict], general: dict[str, dict], threshold: float) -> dict:
    """自信 < threshold の問いだけ大きい 1 体の答えに替える。分野ごとの平均を返す。"""
    ids = [i for i in swarm if i in general]
    per, escalated, seconds = {}, 0, 0.0
    for d in DOMAINS:
        sel = [i for i in ids if swarm[i]["domain"] == d]
        if not sel:
            continue
        correct = 0
        for i in sel:
            s = swarm[i]
            seconds += s["seconds"]
            if s["confidence"] < threshold:
                escalated += 1
                seconds += general[i]["seconds"]
                correct += general[i]["correct"]
            else:
                correct += s["correct"]
        per[d] = round(correct / len(sel), 4)
    return {"threshold": threshold, "per_domain": per, "macro_accuracy": round(sum(per.values()) / len(per), 4) if per else None,
            "escalated_share": round(escalated / len(ids), 4) if ids else None, "seconds_total": round(seconds, 1)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--eval-dir", required=True)
    ap.add_argument("--runs", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    ev = Path(args.eval_dir)
    tables = {k: load(ev / f"{k}.jsonl") for k in ["base05", "general15", "swarm", "swarm_oracle"]}
    report = {"schema": "eve-swarm-report/1", "models": [summarize(k, v) for k, v in tables.items() if v]}
    cards = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(args.runs).glob("*/card.json"))]
    report["specialists"] = cards
    if tables["swarm"] and tables["general15"]:
        report["cascade"] = [cascade(tables["swarm"], tables["general15"], t) for t in [0.0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.01]]
    route_rows = [r for r in tables["swarm"].values() if r.get("route")]
    if route_rows:
        report["routing_accuracy"] = round(sum(r["route"] == r["domain"] for r in route_rows) / len(route_rows), 4)
        report["adapter_switch_ms_mean"] = round(sum(r["switch_ms"] for r in route_rows) / len(route_rows), 3)
    Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
