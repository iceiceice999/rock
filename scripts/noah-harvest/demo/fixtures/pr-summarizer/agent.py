"""PR 要約エージェント。差分とコミットメッセージから短い要約を作る。"""


def summarize_pr(diff_text: str, commit_messages: list[str]) -> str:
    added = sum(1 for line in diff_text.splitlines() if line.startswith("+"))
    removed = sum(1 for line in diff_text.splitlines() if line.startswith("-"))
    bullets = [f"- コミット: {m}" for m in commit_messages[:10]]
    header = f"追加 {added} 行 / 削除 {removed} 行"
    return header + "\n" + "\n".join(bullets)
