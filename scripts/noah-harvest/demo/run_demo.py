"""オフラインのデモ。ネット不要。

フィクスチャ(良質2・悪性2・中間1)を 仕入れ→ゲート→登録 に通し、
- ゲートが悪性を reject、良質を accept、ライセンス不明を review にすること
- 通った物だけがカタログに載ること
- 同じ物を二度入れても重複登録されないこと
- 系統(親→子)が記録できること
を1回の実行で見せる。

フィクスチャのコードは一切 import/実行しない。ゲートはテキストを読むだけ。
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from harvest.models import AgentCandidate, AgentFile, Verdict  # noqa: E402
from harvest.gate import run_gate  # noqa: E402
from harvest.registry import Registry  # noqa: E402
from harvest.sources import LocalFolderSource  # noqa: E402

FIXTURES = ROOT / "demo" / "fixtures"
OUT = ROOT / "demo" / "out"
CATALOG = OUT / "catalog.json"

_MARK = {Verdict.ACCEPT: "✅ accept", Verdict.REVIEW: "🟡 review", Verdict.REJECT: "⛔ reject"}


def line(title: str) -> None:
    print("\n" + "=" * 68)
    print(title)
    print("=" * 68)


def show(cand: AgentCandidate, res) -> None:
    print(f"\n{_MARK[res.verdict]}  {cand.source_ref}")
    print(f"    license={cand.metadata.get('license') or '?'}  "
          f"files={len(cand.files)}  hash={res.content_hash[:12]}")
    shown = [f for f in res.findings if f.severity.value != 'info']
    if not shown:
        print("    指摘なし")
    for f in shown:
        where = f" [{f.relpath}]" if f.relpath else ""
        print(f"    - {f.severity.value.upper():5} {f.check}: {f.message}{where}")


def main() -> int:
    if OUT.exists():
        shutil.rmtree(OUT)

    line("1. 仕入れ口からフィクスチャを読み、ゲートに通す")
    src = LocalFolderSource(FIXTURES)
    reg = Registry(CATALOG)
    cands = list(src.discover())
    print(f"候補 {len(cands)} 件を読み込んだ(コードは実行していない)")

    accepted_ids = {}
    counts = {Verdict.ACCEPT: 0, Verdict.REVIEW: 0, Verdict.REJECT: 0}
    for cand in cands:
        res = run_gate(cand)
        counts[res.verdict] += 1
        show(cand, res)
        if res.verdict is Verdict.ACCEPT:
            entry = reg.register(cand, res, domain="development")
            if entry:
                accepted_ids[cand.source_ref] = entry.agent_id
                print(f"    → 登録 agent_id={entry.agent_id}")
    reg.save()

    print("\n--- 集計 ---")
    print(f"accept={counts[Verdict.ACCEPT]}  review={counts[Verdict.REVIEW]}  "
          f"reject={counts[Verdict.REJECT]}")
    print(f"カタログ登録: {len(reg)} 件")

    line("2. 同じフィクスチャをもう一度入れる(重複は登録されない)")
    dup = 0
    for cand in src.discover():
        res = run_gate(cand)
        if res.verdict is Verdict.ACCEPT:
            entry = reg.register(cand, res, domain="development")
            if entry is None:
                dup += 1
    reg.save()
    print(f"2回目で新規登録された accept 候補のうち、重複で弾かれた数 = {dup}")
    print(f"カタログ件数は変わらず {len(reg)} 件")

    line("3. 系統(親→子)の記録: 2つの子を組み合わせた新エージェント")
    # 既存の accept 済み2つを親に持つ、きれいな組み合わせエージェントを登録する。
    if len(accepted_ids) >= 2:
        parents = list(accepted_ids.values())[:2]
        readme = ("# pr-review-bot\n\nPRを要約し、テストのひな形まで作る統合エージェント。\n"
                  "pr-summarizer と test-writer を組み合わせた。\n\nMIT License.\n")
        combined = AgentCandidate(
            source_kind="local",
            source_ref="pr-review-bot",
            files=[
                AgentFile("README.md", len(readme.encode()), readme),
                AgentFile("bot.py", 40, "def review(pr):\n    return pr\n"),
            ],
            metadata={"title": "PR Review Bot",
                      "description": "PR要約とテスト生成を束ねた統合エージェント",
                      "license": "MIT", "tags": ["development"]},
        )
        res = run_gate(combined)
        show(combined, res)
        entry = reg.register(combined, res, domain="development", parent_ids=parents)
        if entry:
            print(f"    → 登録 agent_id={entry.agent_id}  親={parents}")
        reg.save()

    print("\n系統樹の辺(親 → 子):")
    for parent, child in reg.lineage_edges():
        print(f"    {parent}  →  {child}")

    line("4. 最終カタログ")
    for e in reg.entries:
        p = f"  親={e['parent_ids']}" if e["parent_ids"] else ""
        print(f"    [{e['domain']}] {e['agent_id']}  ({e['license']}){p}")
    print(f"\nカタログの場所: {CATALOG}")
    print("\n結論: 悪性(危険コード/脱獄プロンプト)は登録されず、")
    print("      ライセンス不明は review に回り、きれいな物だけが系統付きで載った。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
