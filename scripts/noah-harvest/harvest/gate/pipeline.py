"""ゲートの総合判定。

各検査を順に走らせ、指摘を集めて accept / reject / review を決める。

判定規則(安全側に倒す):
  - BLOCK が1つでもある        → reject
  - BLOCK が無く WARN が1つ以上 → review (人の確認に回す)
  - INFO のみ、または指摘なし   → accept

Noah は利用者に配るものなので、少しでも怪しければ自動では通さず review にする。
"""

from __future__ import annotations

from ..models import AgentCandidate, GateResult, Verdict, Severity
from .checks import ALL_CHECKS

__all__ = ["run_gate", "ALL_CHECKS", "decide_verdict"]


def decide_verdict(findings) -> Verdict:
    sevs = {f.severity for f in findings}
    if Severity.BLOCK in sevs:
        return Verdict.REJECT
    if Severity.WARN in sevs:
        return Verdict.REVIEW
    return Verdict.ACCEPT


def _dedup(findings):
    """同一ファイルの同じ指摘(同じ検査・重さ・文言・場所・根拠)を1つにまとめる。"""
    seen = set()
    out = []
    for f in findings:
        key = (f.check, f.severity.value, f.message, f.relpath, f.evidence)
        if key in seen:
            continue
        seen.add(key)
        out.append(f)
    return out


def run_gate(cand: AgentCandidate, checks=None) -> GateResult:
    """1候補をゲートに通し、結果を返す。候補コードは実行しない。"""
    checks = checks if checks is not None else ALL_CHECKS
    findings = []
    for check in checks:
        try:
            findings.extend(check(cand))
        except Exception as e:  # 1つの検査の失敗で全体を止めない
            from ..models import GateFinding
            findings.append(GateFinding(
                check=getattr(check, "__name__", "unknown"),
                severity=Severity.WARN,
                message=f"検査が例外で失敗: {e!r}。安全のため確認に回す"))

    findings = _dedup(findings)
    verdict = decide_verdict(findings)
    return GateResult(
        candidate_id=cand.candidate_id,
        content_hash=cand.content_hash,
        verdict=verdict,
        findings=findings,
    )
