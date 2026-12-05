"""仕入れ→ゲート→登録 のつなぎ(コマンドライン)。

使い方の例:
  # ローカルフォルダの中身を検査して結果を見る(登録はしない)
  python -m harvest.cli scan --source local --path demo/fixtures

  # ローカルフォルダを検査し、通った物をカタログに登録する
  python -m harvest.cli harvest --source local --path demo/fixtures \
      --domain development --registry demo/out/catalog.json

  # HuggingFace の gated モデルを一次スクリーニング(ネット必要)
  python -m harvest.cli scan --source huggingface --search agent --gated-only

  # GitHub を検索して一次スクリーニング(ネット必要。GITHUB_TOKEN 任意)
  python -m harvest.cli scan --source github --query "mcp agent"
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Iterable

from .models import AgentCandidate, GateResult, Verdict
from .gate import run_gate
from .registry import Registry
from .sources import LocalFolderSource
from .sources.huggingface import HuggingFaceSource
from .sources.github import GitHubSource
from .deep import deep_rescan, GitHubDeepFetcher, HuggingFaceDeepFetcher
from .catalog import export_catalog
from .lineage_viz import write_standalone


def build_source(args):
    gh_token = getattr(args, "github_token", None)
    hf_token = getattr(args, "hf_token", None)
    if args.source == "local":
        return LocalFolderSource(args.path)
    if args.source == "huggingface":
        return HuggingFaceSource(search=args.search, limit=args.limit,
                                 gated_only=args.gated_only, token=hf_token)
    if args.source == "github":
        return GitHubSource(query=args.query, limit=args.limit, token=gh_token)
    raise SystemExit(f"未対応の source: {args.source}")


_MARK = {Verdict.ACCEPT: "✅ accept", Verdict.REVIEW: "🟡 review", Verdict.REJECT: "⛔ reject"}


def _collapse(findings):
    """表示用に (重さ・検査・文言) が同じ指摘をまとめ、件数と例のファイルを付ける。"""
    groups = {}
    order = []
    for f in findings:
        if f.severity.value == "info":
            continue
        key = (f.severity.value, f.check, f.message)
        if key not in groups:
            groups[key] = []
            order.append(key)
        if f.relpath:
            groups[key].append(f.relpath)
    rows = []
    for key in order:
        sev, check, msg = key
        paths = groups[key]
        rows.append((sev, check, msg, paths))
    return rows


def print_result(cand: AgentCandidate, res: GateResult) -> None:
    print(f"\n{_MARK[res.verdict]}  {cand.candidate_id}")
    lic = cand.metadata.get("license") or "?"
    print(f"    license={lic}  files={len(cand.files)}  hash={res.content_hash[:12]}")
    for sev, check, msg, paths in _collapse(res.findings):
        if len(paths) > 1:
            where = f" [{paths[0]} 他 {len(paths)-1} 件]"
        elif paths:
            where = f" [{paths[0]}]"
        else:
            where = ""
        print(f"    - {sev.upper():5} {check}: {msg}{where}")


def run_scan(cands: Iterable[AgentCandidate]) -> dict:
    counts = {Verdict.ACCEPT: 0, Verdict.REVIEW: 0, Verdict.REJECT: 0}
    for cand in cands:
        res = run_gate(cand)
        counts[res.verdict] += 1
        print_result(cand, res)
    print("\n--- 集計 ---")
    print(f"accept={counts[Verdict.ACCEPT]}  "
          f"review={counts[Verdict.REVIEW]}  "
          f"reject={counts[Verdict.REJECT]}")
    return counts


def _pick_fetcher(source_kind: str, gh_token=None, hf_token=None):
    if source_kind == "github":
        return GitHubDeepFetcher(token=gh_token)
    if source_kind == "huggingface":
        return HuggingFaceDeepFetcher(token=hf_token)
    return None  # local は本体がすでに手元にある


def run_harvest(cands: Iterable[AgentCandidate], registry_path: str, domain: str,
                deep: bool = False, gh_token=None, hf_token=None) -> dict:
    """検査して通った物を登録する。

    deep=True なら二段階: 一次(カード判定)で reject でないものだけ本体を取り寄せ、
    全ファイルで再検査し、その最終判定で登録する。
    """
    reg = Registry(registry_path)
    counts = {Verdict.ACCEPT: 0, Verdict.REVIEW: 0, Verdict.REJECT: 0,
              "registered": 0, "dup": 0, "deep": 0}
    for cand in cands:
        res = run_gate(cand)

        if deep and res.verdict is not Verdict.REJECT:
            fetcher = _pick_fetcher(cand.source_kind, gh_token, hf_token)
            if fetcher is not None:
                counts["deep"] += 1
                res, cand = deep_rescan(cand, fetcher)

        counts[res.verdict] += 1
        print_result(cand, res)
        if res.verdict is Verdict.ACCEPT:
            entry = reg.register(cand, res, domain=domain)
            if entry is None:
                counts["dup"] += 1
                print("    (重複のため登録せず)")
            else:
                counts["registered"] += 1
                print(f"    → 登録 agent_id={entry.agent_id}")
    reg.save()
    print("\n--- 集計 ---")
    print(f"accept={counts[Verdict.ACCEPT]}  review={counts[Verdict.REVIEW]}  "
          f"reject={counts[Verdict.REJECT]}  登録={counts['registered']}  "
          f"重複={counts['dup']}  深い走査={counts['deep']}")
    print(f"カタログ: {registry_path}  (累計 {len(reg)} 件)")
    return counts


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="noah-harvest: 合法エージェントの仕入れ・検査・登録")
    sub = p.add_subparsers(dest="cmd", required=True)

    def add_source_args(sp):
        sp.add_argument("--source", choices=["local", "huggingface", "github"], default="local")
        sp.add_argument("--path", default="demo/fixtures", help="local 源のフォルダ")
        sp.add_argument("--search", default="agent", help="huggingface の検索語")
        sp.add_argument("--query", default="ai agent", help="github の検索語")
        sp.add_argument("--limit", type=int, default=20)
        sp.add_argument("--gated-only", action="store_true", help="huggingface: gated のみ")
        sp.add_argument("--github-token", default=os.environ.get("GITHUB_TOKEN"),
                        help="GitHub トークン(限定公開/レート制限向け。既定は $GITHUB_TOKEN)")
        sp.add_argument("--hf-token", default=os.environ.get("HF_TOKEN"),
                        help="HuggingFace トークン(gated 向け。既定は $HF_TOKEN)")

    sp_scan = sub.add_parser("scan", help="検査して結果を表示(登録しない)")
    add_source_args(sp_scan)

    sp_h = sub.add_parser("harvest", help="検査して通った物を登録する")
    add_source_args(sp_h)
    sp_h.add_argument("--registry", default="demo/out/catalog.json")
    sp_h.add_argument("--domain", default="development")
    sp_h.add_argument("--deep", action="store_true",
                      help="二段階: 一次通過後に本体を取り寄せて全ファイル再検査")

    sp_e = sub.add_parser("export", help="内部レジストリから Noah カタログを書き出す")
    sp_e.add_argument("--registry", default="demo/out/catalog.json")
    sp_e.add_argument("--out", default="demo/out/noah_catalog.json")

    sp_v = sub.add_parser("viz", help="系統樹をHTMLで書き出す")
    sp_v.add_argument("--registry", default="demo/out/catalog.json")
    sp_v.add_argument("--out", default="demo/out/lineage.html")

    sp_i = sub.add_parser("intake", help="配布zipをlocal源が読める形に安全展開する")
    sp_i.add_argument("--zip", required=True, help="取り込む zip")
    sp_i.add_argument("--dest", default="staged", help="展開先フォルダ")
    sp_i.add_argument("--single", action="store_true",
                      help="zip全体を1エージェントとして展開する")

    sp_r = sub.add_parser("review-drops", help="出典付きの配布物を静的検査し、承認済みの紹介だけを準備する")
    sp_r.add_argument("--manifest", required=True, help="運営が作成した候補記録")
    sp_r.add_argument("--path", required=True, help="候補のフォルダを置く親フォルダ")
    sp_r.add_argument("--approvals", help="審査済みの版を固定した承認記録")
    sp_r.add_argument("--scout-out", help="審査済み紹介の新規JSONファイル")

    args = p.parse_args(argv)

    if args.cmd == "review-drops":
        from .reviewed import review_drops
        if args.scout_out and not args.approvals:
            p.error("--scout-out requires --approvals")
        try:
            report, scout = review_drops(args.manifest, args.path, args.approvals)
            if args.scout_out:
                with Path(args.scout_out).open("x", encoding="utf-8") as output:
                    json.dump(scout, output, ensure_ascii=False, indent=2)
                    output.write("\n")
            print(json.dumps(report, ensure_ascii=False, indent=2))
        except (ValueError, OSError) as error:
            p.error(str(error))
        return 0

    if args.cmd == "intake":
        from .intake import unpack_bundle
        dest = unpack_bundle(args.zip, args.dest, as_single=args.single)
        print(f"展開した: {dest}")
        print(f"次: python -m harvest.cli harvest --source local --path {dest} "
              f"--domain development --deep")
        return 0

    if args.cmd == "export":
        reg = Registry(args.registry)
        catalog = export_catalog(reg.entries, args.out)
        print(f"Noah カタログを書き出した: {args.out}")
        print(f"  エージェント {len(catalog['agents'])} 件、"
              f"系統の辺 {len(catalog['lineage']['edges'])} 本")
        return 0

    if args.cmd == "viz":
        reg = Registry(args.registry)
        write_standalone(reg.entries, args.out)
        print(f"系統樹を書き出した: {args.out}  (エージェント {len(reg)} 件)")
        return 0

    src = build_source(args)
    cands = src.discover()

    if args.cmd == "scan":
        run_scan(cands)
    elif args.cmd == "harvest":
        run_harvest(cands, args.registry, args.domain, deep=args.deep,
                    gh_token=args.github_token, hf_token=args.hf_token)
    return 0


if __name__ == "__main__":
    sys.exit(main())
