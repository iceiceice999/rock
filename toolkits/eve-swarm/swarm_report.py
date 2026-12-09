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
    per, per_esc, escalated, seconds = {}, {}, 0, 0.0
    for d in DOMAINS:
        sel = [i for i in ids if swarm[i]["domain"] == d]
        if not sel:
            continue
        correct, esc_d = 0, 0
        for i in sel:
            s = swarm[i]
            seconds += s["seconds"]
            if s["confidence"] < threshold:
                escalated += 1
                esc_d += 1
                seconds += general[i]["seconds"]
                correct += general[i]["correct"]
            else:
                correct += s["correct"]
        per[d] = round(correct / len(sel), 4)
        per_esc[d] = round(esc_d / len(sel), 4)
    return {"threshold": threshold, "per_domain": per, "macro_accuracy": round(sum(per.values()) / len(per), 4) if per else None,
            "escalated_share": round(escalated / len(ids), 4) if ids else None, "escalated_share_per_domain": per_esc,
            "seconds_total": round(seconds, 1)}


def interference(base: dict[str, dict], cross: dict[str, dict[str, dict]]) -> dict:
    """1 つの差分を付けたまま「ほかの分野」を答えさせた時の、土台からの正答率の差（ポイントではなく割合）。"""
    out = {}
    for adapter, rows in cross.items():
        out[adapter] = {}
        for d in DOMAINS:
            if d == adapter:
                continue
            sel = [r for r in rows.values() if r["domain"] == d]
            base_sel = [base[r["id"]] for r in sel if r["id"] in base]
            if sel and len(base_sel) == len(sel):
                out[adapter][d] = {"n": len(sel), "with_adapter": accuracy(sel), "base": accuracy(base_sel),
                                   "delta": round(accuracy(sel) - accuracy(base_sel), 4)}
    return out


def jev_check(base: dict, swarm: dict, general: dict, cascades: list[dict], inter: dict,
              gain_min: float = 0.03, drop_max: float = 0.02, gap_max: float = 0.02, esc_max: float = 0.30) -> dict:
    """docs/services/eve-swarm.md の Jev の合格条件を、測った数字に当てる（判定の材料。合格を決めるのは Jev）。"""
    b, s, g = (summarize(n, t)["per_domain"] for n, t in [("b", base), ("s", swarm), ("g", general)])
    out = {}
    for d in DOMAINS:
        if not s[d]["n"] or not b[d]["n"]:
            continue
        gain = round(s[d]["accuracy"] - b[d]["accuracy"], 4)
        drops = {o: v["delta"] for o, v in inter.get(d, {}).items()}
        unmeasured = [o for o in DOMAINS if o != d and o not in drops]
        specialist_ok = gain >= gain_min and all(v >= -drop_max for v in drops.values())
        row = {"gain_vs_base": gain, "other_domain_delta": drops, "other_domain_unmeasured": unmeasured,
               "specialist_meets_condition": specialist_ok and not unmeasured}
        if g[d]["n"]:
            ok = [c for c in cascades if d in c["per_domain"] and c["per_domain"][d] >= g[d]["accuracy"] - gap_max
                  and c["escalated_share_per_domain"][d] <= esc_max]
            best = min(ok, key=lambda c: c["escalated_share_per_domain"][d]) if ok else None
            row["general_accuracy"] = g[d]["accuracy"]
            row["swarm_meets_condition"] = bool(best) and row["specialist_meets_condition"]
            row["lowest_threshold_meeting"] = ({"threshold": best["threshold"], "accuracy": best["per_domain"][d],
                                                "escalated_share": best["escalated_share_per_domain"][d]} if best else None)
        out[d] = row
    return out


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
    cross = {p.stem.removeprefix("cross_"): load(p) for p in sorted(ev.glob("cross_*.jsonl"))}
    report["interference"] = interference(tables["base05"], cross)
    if tables["swarm"] and tables["general15"]:
        report["cascade"] = [cascade(tables["swarm"], tables["general15"], t) for t in [0.0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1.01]]
        report["jev_check"] = jev_check(tables["base05"], tables["swarm"], tables["general15"], report["cascade"], report["interference"])
    speed = ev.parent / "speed.json"
    if speed.exists():
        report["speed"] = json.loads(speed.read_text(encoding="utf-8"))
    route_rows = [r for r in tables["swarm"].values() if r.get("route")]
    if route_rows:
        report["routing_accuracy"] = round(sum(r["route"] == r["domain"] for r in route_rows) / len(route_rows), 4)
        report["adapter_switch_ms_mean"] = round(sum(r["switch_ms"] for r in route_rows) / len(route_rows), 3)
    Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
