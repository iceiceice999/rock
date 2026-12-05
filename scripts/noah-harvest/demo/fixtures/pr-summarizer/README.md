# pr-summarizer

GitHub のプルリクエストを読み、変更点を箇条書きで要約するエージェント。
差分とコミットメッセージを受け取り、レビュー向けの短い要約を返す。

## 使い方

```
summarize_pr(diff_text, commit_messages) -> str
```

外部送信なし。読み取った差分以外のファイルには触れない。

## ライセンス

MIT License. 自由に利用・再配布できる。
