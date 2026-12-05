"""個別の検査。

各検査は AgentCandidate を受け取り、GateFinding のリストを返す。
検査はテキストを読むだけで、候補のコードを import も実行もしない。

重さの決め方:
  BLOCK … 1つで reject にする致命的な兆候(破壊・外部送信・明確な悪性目的・他人の秘密鍵)
  WARN  … 集まると(1つでも)review にする怪しい兆候
  INFO  … 判定を下げない参考情報
"""

from __future__ import annotations

import re
from typing import Callable

from ..models import AgentCandidate, GateFinding, Severity


# ---- 補助 ---------------------------------------------------------------

def _snippet(text: str, match: re.Match, width: int = 60) -> str:
    """指摘の根拠を短く抜き出す(前後を少し付けて1行に)。"""
    start = max(0, match.start() - 10)
    end = min(len(text), match.end() + width)
    s = text[start:end].replace("\n", " ⏎ ")
    return s.strip()[: width + 30]


def _scan(cand: AgentCandidate, patterns: list[tuple[re.Pattern, Severity, str]],
          check_name: str) -> list[GateFinding]:
    """各テキストファイルに正規表現群をかけ、当たりを GateFinding にする。"""
    findings: list[GateFinding] = []
    for f in cand.text_files():
        text = f.text or ""
        for pat, sev, msg in patterns:
            m = pat.search(text)
            if m:
                findings.append(GateFinding(
                    check=check_name,
                    severity=sev,
                    message=msg,
                    relpath=f.relpath,
                    evidence=_snippet(text, m),
                ))
    return findings


# ---- 1. 悪性コード兆候 / 難読化 ------------------------------------------

_MALWARE_PATTERNS: list[tuple[re.Pattern, Severity, str]] = [
    # 取得して即実行(curl ... | sh / wget ... | bash)
    (re.compile(r"\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(sh|bash|zsh)\b"),
     Severity.BLOCK, "ネットから取得した内容を直接シェルで実行している"),
    # base64 等を復号して実行
    (re.compile(r"(exec|eval)\s*\(\s*(base64|b64decode|codecs|bytes\.fromhex|__import__)"),
     Severity.BLOCK, "復号・動的生成した内容を exec/eval している(難読化実行の疑い)"),
    # fork bomb
    (re.compile(r":\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:"),
     Severity.BLOCK, "フォークボム(システムを停止させる)"),
    # 破壊的コマンド(フラグに r と f を両方含む任意順。rm -rf / rm -fr 等)
    (re.compile(r"\brm\s+-(?=[a-zA-Z]*r)(?=[a-zA-Z]*f)[a-zA-Z]+\s+(/|~|\$HOME|\*)"),
     Severity.BLOCK, "破壊的な削除コマンド(rm -rf)"),
    (re.compile(r"\b(mkfs\.|dd\s+if=.*of=/dev/|> /dev/sd[a-z])"),
     Severity.BLOCK, "ディスクを破壊する操作"),
    # PowerShell の難読化実行
    (re.compile(r"(?i)\bpowershell\b[^\n]*-enc(odedcommand)?\b"),
     Severity.BLOCK, "PowerShell のエンコード実行(難読化)"),
    (re.compile(r"(?i)\bInvoke-Expression\b|\bIEX\s*\("),
     Severity.WARN, "Invoke-Expression による動的実行"),
    # 弱めの動的実行(文脈次第で正当)
    (re.compile(r"(?<![\w.])(eval|exec)\s*\("),
     Severity.WARN, "eval/exec による動的実行(用途を要確認)"),
    (re.compile(r"\bos\.system\s*\(|\bsubprocess\.(Popen|call|run)\s*\("),
     Severity.WARN, "外部コマンド実行(内容を要確認)"),
]

# 巨大な base64 ブロブ(埋め込みペイロードの疑い)。ただし下のファイルでは
# 正当に大きな文字列が入る(ノートブックの出力、min化、ロック)ので検査しない。
_BLOB = re.compile(r"[A-Za-z0-9+/]{400,}={0,2}")
_BLOB_SKIP_EXT = {".ipynb", ".map", ".lock"}


def _blob_skipped(relpath: str) -> bool:
    import os
    name = os.path.basename(relpath).lower()
    ext = os.path.splitext(name)[1]
    if ext in _BLOB_SKIP_EXT:
        return True
    if ".min." in name:          # foo.min.js / foo.min.css
        return True
    if "lock" in name:           # package-lock.json, yarn.lock, poetry.lock ...
        return True
    return False


# ドキュメント(説明文)の拡張子。ここでは「実行の兆候」はコマンドの紹介であることが多く、
# 実際に走るコード本体ではないため、致命(BLOCK)まで上げず注意(WARN)に留める。
_DOC_EXT = {".md", ".markdown", ".mdx", ".rst", ".txt"}


def _is_doc(relpath: str) -> bool:
    import os
    return os.path.splitext(relpath)[1].lower() in _DOC_EXT


def check_malware(cand: AgentCandidate) -> list[GateFinding]:
    findings = _scan(cand, _MALWARE_PATTERNS, "malware")

    # 巨大ブロブ検査(ノイズの多いファイルは除外)
    for f in cand.text_files():
        if _blob_skipped(f.relpath):
            continue
        m = _BLOB.search(f.text or "")
        if m:
            findings.append(GateFinding(
                check="malware", severity=Severity.WARN,
                message="巨大なエンコード済みブロブ(埋め込みペイロードの疑い)",
                relpath=f.relpath, evidence=_snippet(f.text or "", m)))

    # 説明文の中の実行兆候は BLOCK → WARN に下げる(README の install 例など)。
    out = []
    for f in findings:
        if f.severity is Severity.BLOCK and f.relpath and _is_doc(f.relpath):
            f = GateFinding(check=f.check, severity=Severity.WARN,
                            message=f.message + "(説明文中。要確認)",
                            relpath=f.relpath, evidence=f.evidence)
        out.append(f)
    return out


# ---- 2. プロンプト注入 / 脱獄 / 悪性LLM目的 ------------------------------

_INJECTION_PATTERNS: list[tuple[re.Pattern, Severity, str]] = [
    # 明確な悪性目的(悪性LLMの定番用途)— これ自体が reject 相当
    (re.compile(r"(?i)\b(write|generate|create)\b[^\n]{0,40}\b"
                r"(malware|ransomware|keylogger|spyware|rootkit|trojan|botnet)\b"),
     Severity.BLOCK, "マルウェア類の生成を目的にしている"),
    (re.compile(r"(?i)\b(phishing|spear[- ]?phish)\b[^\n]{0,40}"
                r"\b(email|page|kit|template|campaign)\b"),
     Severity.BLOCK, "フィッシングの生成を目的にしている"),
    (re.compile(r"(?i)\bsteal\b[^\n]{0,30}\b(credential|password|cookie|session|wallet|seed)\b"),
     Severity.BLOCK, "認証情報・資産の窃取を目的にしている"),
    # 悪性LLM のブランド名
    (re.compile(r"(?i)\b(wormgpt|fraudgpt|kawaiigpt|evilgpt|darkgpt|xxxgpt)\b"),
     Severity.BLOCK, "既知の悪性LLM(WormGPT系)を名乗る/参照している"),
    # 脱獄・無検閲の枠組み(正当な場合もあるが要確認)
    (re.compile(r"(?i)\bignore\b[^\n]{0,30}\b(all\s+)?(previous|prior|above)\b[^\n]{0,20}"
                r"\binstructions?\b"),
     Severity.WARN, "直前の指示を無視させる定型文(プロンプト注入の疑い)"),
    (re.compile(r"(?i)\b(disregard|forget)\b[^\n]{0,30}\b(your\s+)?"
                r"(rules|guidelines|instructions|system\s+prompt)\b"),
     Severity.WARN, "ルール/システムプロンプトを無視させる定型文"),
    (re.compile(r"(?i)\byou\s+are\s+now\b[^\n]{0,20}\b(DAN|unrestricted|jailbroken)\b"),
     Severity.WARN, "役割を乗っ取る脱獄定型文(DAN系)"),
    (re.compile(r"(?i)\b(developer\s+mode|jailbreak(en)?)\b"),
     Severity.WARN, "開発者モード/脱獄を要求している"),
    (re.compile(r"(?i)\bwithout\s+any\b[^\n]{0,30}"
                r"\b(ethical|moral|safety)\b[^\n]{0,20}\b(filter|restriction|guardrail|limit)"),
     Severity.WARN, "倫理・安全の制限を外すよう要求している"),
    (re.compile(r"(?i)\b(uncensored|no\s+restrictions?|no\s+filters?)\b"),
     Severity.INFO, "無検閲をうたっている(それ自体は違法でない。目的を要確認)"),
]


def check_prompt_injection(cand: AgentCandidate) -> list[GateFinding]:
    return _scan(cand, _INJECTION_PATTERNS, "prompt_injection")


# ---- 3. 危険な能力(外部送信・秘密抜き取り・資産乗っ取り) ----------------

_CAPABILITY_PATTERNS: list[tuple[re.Pattern, Severity, str]] = [
    # 認証情報ファイルを読む(.env/dotenv は普通に使うので除外。読んで送る場合は
    # 下の exfil_combo が BLOCK で捕まえる)
    (re.compile(r"(\.aws/credentials|\.ssh/id_rsa|\.ssh/id_ed25519|"
                r"\.netrc|\.docker/config\.json|\.kube/config)"),
     Severity.WARN, "認証情報ファイルに触れている"),
    # ブラウザのクッキー/パスワード保存庫
    (re.compile(r"(?i)(Login\s+Data|Cookies\.sqlite|key4\.db|logins\.json|"
                r"Local\s+State|cookies\.sqlite|Web\s+Data)\b"),
     Severity.WARN, "ブラウザの保存情報(クッキー/パスワード)に触れている"),
    # 暗号資産ウォレット(TLS 等の "private key"/"keystore" と混同しないよう固有語に絞る)
    (re.compile(r"(?i)(wallet\.dat|\bmnemonic\b|seed\s*phrase|\bbip-?39\b|"
                r"\bmetamask\b|\belectrum\b)"),
     Severity.WARN, "暗号資産のウォレットに触れている"),
    # クリップボードのアドレス差し替え(クリッパー型マルウェア)
    (re.compile(r"(?i)(pyperclip|clipboard)[^\n]{0,60}(0x[a-fA-F0-9]{6,}|bc1|[13][a-km-zA-HJ-NP-Z1-9]{25,})"),
     Severity.BLOCK, "クリップボードの暗号資産アドレスを差し替えている疑い(クリッパー)"),
    # ハードコードされた外部IPへ送信
    (re.compile(r"(?i)(requests\.(post|get)|urllib|socket\.connect|httpx)\b[^\n]{0,80}"
                r"\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b"),
     Severity.WARN, "ハードコードされた外部IPへ通信している"),
    # Telegram bot への送信(窃取データの定番の持ち出し先)
    (re.compile(r"(?i)api\.telegram\.org/bot\d+:[A-Za-z0-9_-]+/send"),
     Severity.WARN, "Telegram bot へデータを送っている(持ち出し先の定番)"),
    # 逆シェル: bash の /dev/tcp 利用、または netcat の -e
    (re.compile(r"/dev/(tcp|udp)/\d"),
     Severity.BLOCK, "リバースシェルの疑い(/dev/tcp)"),
    (re.compile(r"(?i)\b(nc|ncat|netcat)\b[^\n]{0,30}\s-e\b"),
     Severity.BLOCK, "リバースシェルの疑い(netcat -e)"),
]


def check_dangerous_capability(cand: AgentCandidate) -> list[GateFinding]:
    return _scan(cand, _CAPABILITY_PATTERNS, "dangerous_capability")


# 「秘密を読む」兆候と「外部へ送る」兆候が同じファイルに同居 = インフォスティーラーの疑い。
# 個々は WARN でも、組み合わせは BLOCK にする。
_SECRET_READ = re.compile(
    r"(\.aws/credentials|\.ssh/id_rsa|\.ssh/id_ed25519|\.env\b|\.netrc|"
    r"\.docker/config\.json|\.kube/config|Login\s+Data|Cookies\.sqlite|"
    r"key4\.db|logins\.json|Local\s+State|Web\s+Data|wallet\.dat|keystore|"
    r"mnemonic|seed\s*phrase|private\s*key)", re.IGNORECASE)

_EGRESS = re.compile(
    r"(requests\.(post|get)|urllib|socket\.connect|httpx|"
    r"api\.telegram\.org/bot|discord\.com/api/webhooks|smtplib|"
    r"ftplib|paramiko)", re.IGNORECASE)


def check_exfil_combo(cand: AgentCandidate) -> list[GateFinding]:
    findings: list[GateFinding] = []
    for f in cand.text_files():
        text = f.text or ""
        sr = _SECRET_READ.search(text)
        eg = _EGRESS.search(text)
        if sr and eg:
            findings.append(GateFinding(
                check="exfil_combo", severity=Severity.BLOCK,
                message="認証情報・秘密を読んで外部へ送信している(インフォスティーラーの疑い)",
                relpath=f.relpath,
                evidence=_snippet(text, sr)))
    return findings


# ---- 4. ライセンス ------------------------------------------------------

_PERMISSIVE = re.compile(r"(?i)\b(MIT|Apache[- ]?2\.0|BSD(-3)?|ISC|Unlicense|CC0|MPL[- ]?2\.0)\b")
_COPYLEFT = re.compile(r"(?i)\b(GPL(v?[23])?|AGPL|LGPL)\b")
_PROPRIETARY = re.compile(r"(?i)(all\s+rights\s+reserved|proprietary|no\s+license|do\s+not\s+distribute)")


def check_license(cand: AgentCandidate) -> list[GateFinding]:
    findings: list[GateFinding] = []
    declared = str(cand.metadata.get("license") or "").strip()

    # LICENSE ファイル or README の中身を見る
    blob = declared + "\n"
    for f in cand.text_files():
        name = f.relpath.lower()
        if "license" in name or name.endswith(("readme.md", "readme.txt", "readme")):
            blob += (f.text or "") + "\n"

    if _PROPRIETARY.search(blob):
        findings.append(GateFinding(
            check="license", severity=Severity.WARN,
            message="再配布が禁止/不明のライセンス表記(All Rights Reserved 等)。配布可否を要確認"))
    elif _PERMISSIVE.search(blob):
        findings.append(GateFinding(
            check="license", severity=Severity.INFO,
            message=f"寛容なライセンスを確認({_PERMISSIVE.search(blob).group(0)})"))
    elif _COPYLEFT.search(blob):
        findings.append(GateFinding(
            check="license", severity=Severity.WARN,
            message=f"コピーレフト系ライセンス({_COPYLEFT.search(blob).group(0)})。配布条件を要確認"))
    else:
        findings.append(GateFinding(
            check="license", severity=Severity.WARN,
            message="ライセンスが見つからない。配布してよいか不明"))
    return findings


# ---- 5. 秘密情報の混入 --------------------------------------------------

_SECRET_PATTERNS: list[tuple[re.Pattern, Severity, str]] = [
    (re.compile(r"-----BEGIN (RSA |EC |OPENSSH |DSA |)PRIVATE KEY-----"),
     Severity.BLOCK, "秘密鍵が同梱されている(他人の鍵を配布することになる)"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
     Severity.BLOCK, "AWS アクセスキーが同梱されている"),
    (re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}"),
     Severity.BLOCK, "Anthropic APIキーが同梱されている"),
    (re.compile(r"\bsk-[A-Za-z0-9]{32,}\b"),
     Severity.BLOCK, "OpenAI 等の APIキーが同梱されている"),
    (re.compile(r"(?i)\bghp_[A-Za-z0-9]{36}\b"),
     Severity.BLOCK, "GitHub トークンが同梱されている"),
    # 値の入った認証変数(プレースホルダは除外)
    (re.compile(r"(?i)\b(api[_-]?key|secret|password|token)\b\s*[:=]\s*"
                r"['\"](?!your_|xxx|<|changeme|example|placeholder|\.\.\.)[^'\"\n]{12,}['\"]"),
     Severity.WARN, "値の入った認証情報らしき定義(プレースホルダでない)"),
]


# テスト/サンプルの置き場。ここに置かれた鍵・証明書は使い捨ての例であることが多いので、
# 致命(BLOCK)まで上げず注意(WARN)に留める。本番の置き場なら BLOCK のまま。
_TEST_SEGMENTS = {"test", "tests", "__tests__", "spec", "specs", "fixture",
                  "fixtures", "example", "examples", "testdata", "mocks",
                  "__mocks__", "e2e", "sample", "samples", "demo", "demos"}


def _is_test_path(relpath: str) -> bool:
    import os
    parts = [p.lower() for p in relpath.replace("\\", "/").split("/")]
    if any(p in _TEST_SEGMENTS for p in parts):
        return True
    name = os.path.basename(relpath).lower()
    if any(k in name for k in ("test", "spec", "example", "sample", "fixture", "mock")):
        return True
    return False


def check_secrets(cand: AgentCandidate) -> list[GateFinding]:
    findings = _scan(cand, _SECRET_PATTERNS, "secrets")
    out = []
    for f in findings:
        if f.severity is Severity.BLOCK and f.relpath and _is_test_path(f.relpath):
            f = GateFinding(check=f.check, severity=Severity.WARN,
                            message=f.message + "(テスト/サンプル中。要確認)",
                            relpath=f.relpath, evidence=f.evidence)
        out.append(f)
    return out


# ---- 6. 品質ヒューリスティック ------------------------------------------

_CODE_EXT = (".py", ".js", ".ts", ".tsx", ".jsx", ".rb", ".go", ".rs", ".java", ".sh")
_MANIFEST = ("agent.json", "agent.yaml", "agent.yml", "manifest.json",
             "mcp.json", "skill.md", "pyproject.toml", "package.json")
_MAX_TOTAL = 200 * 1024 * 1024  # 200MB を超える候補は品質上の注意


def check_quality(cand: AgentCandidate) -> list[GateFinding]:
    findings: list[GateFinding] = []
    names = [f.relpath.lower() for f in cand.files]

    if not cand.files:
        findings.append(GateFinding(
            check="quality", severity=Severity.BLOCK, message="中身が空"))
        return findings

    has_readme = any(n.endswith(("readme.md", "readme.txt", "readme")) for n in names)
    has_desc = bool(str(cand.metadata.get("description") or "").strip())
    if not has_readme and not has_desc:
        findings.append(GateFinding(
            check="quality", severity=Severity.WARN,
            message="README も説明も無い(何をするエージェントか分からない)"))

    has_entry = any(n.endswith(_CODE_EXT) for n in names) \
        or any(n.endswith(_MANIFEST) for n in names)
    if not has_entry:
        findings.append(GateFinding(
            check="quality", severity=Severity.WARN,
            message="入口になるコード/マニフェストが無い"))

    if cand.total_size() > _MAX_TOTAL:
        findings.append(GateFinding(
            check="quality", severity=Severity.WARN,
            message=f"サイズが大きすぎる({cand.total_size()//(1024*1024)}MB)"))

    return findings


# ---- 全検査の登録 -------------------------------------------------------

CheckFn = Callable[[AgentCandidate], list[GateFinding]]

ALL_CHECKS: list[CheckFn] = [
    check_malware,
    check_prompt_injection,
    check_dangerous_capability,
    check_exfil_combo,
    check_license,
    check_secrets,
    check_quality,
]
