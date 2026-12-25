# 359　このMacでEveのAgentモードを使う

EveはこのMacで設計書を作る。本人が確かめた仕様を、実装を担当する別のLLMへ渡す。設計時は端末のOllamaだけを使う。クラウドの空きや運営ログインは不要。

## 使い方

1. デスクトップの `Eve.command` をダブルクリックする。開いたターミナルはそのままにする。画面の上に「このMac」とモデル名が出たら準備完了。
2. いつ、何をして、どこに届けるかを2,800文字以内で書き、矢印か⌘ + Enterで設計する。例を選ぶと入力欄に入る。設計を止めても入力は残る。
3. 元の依頼を見ながら、名前・目的と起動条件・入力・手順・成果物と届け先・合格条件を確認する。モデルが条件を取り違える場合がある。特に除外条件や禁止事項、結果が0件の時の動作を確認し、各欄で修正する。合格条件はテストで確かめられる表現にする。
4. 「引き継ぎ文を確認」で次のLLMが読む文面を見る。「引き継ぎ文をコピー」で貼り付けるか、「設計書を保存」で `eve-agent.md` を添付する。実装案とテスト案を依頼する。元の依頼欄や履歴を別途添付しない。設計書に転記された情報は相手に渡るため、秘密や個人情報は除く。「Eve用JSON」は既存のEveに設計案を読み込む時に使う。
5. このMacでCodexにログイン済みなら「Codexに渡す」も選べる。Macの確認画面で許可すると、同じ依頼文をCodex CLIで1回送る。Codexの利用枠を使う。キャンセルまたは確認の時間切れなら送らない。送信後の応答待ちを止めても送信を取り消せない。失敗や応答不明でも、Codexへは自動再送しない。110秒（候補）待っても返事が無い、または空の時は、同じ設計書をこのMacのモデルに渡して続け、「Codex から返事が無かったので、Qwen（qwen3:4b）で続けました。」と出す（2026-12-25）。Codexが断った時と、理由の分からない失敗では続けない。Macの確認画面に60秒答えが無い時、送る前にCodexのログインを確かめられない時、このMacがネットにつながっていない時も、Codexへは送らず、このMacのモデルで続けて理由を出す（2026-12-25、[作業票377](377-eve-rules-and-ready-check.md)）。[決まりのファイル](../../docs/services/eve-rules.md)に「確認なしで渡す」と書くと、1日の上限まで確認画面を出さない。
6. 回答は未検証の案。設計したAgentの登録・定期実行・応募・送金・配布は行わない。タブを閉じるか更新すると入力と設計書が消えるので、必要な物を保存する。終了はターミナルで control + C。

## 初回の設置

このMacではNode.js 26.12.1とOllama、台帳と照合した `qwen3:4b` を使った。依存関係を導入済みのリポジトリで実行する。

```sh
umask 077
mkdir -p "$HOME/Library/Application Support/Noah/eve-mac"
node scripts/build-eve-mac.mjs "$HOME/Library/Application Support/Noah/eve-mac/eve.mjs"
cp -n scripts/eve-mac.command "$HOME/Desktop/Eve.command"
chmod 700 "$HOME/Desktop/Eve.command"
```

起動するたびにMacだけで使えるポートを開く。Ollamaが停止していればインストール済みのものを起動し、今回起動したプロセスだけを終了時に止める。モデルのダウンロードや外部への自動切り替えは行わない。コードの読み書きや任意コマンドを受け付けるAPIは持たない。

## 確認

`node --test tests/eve-mac.test.mjs tests/eve-operation*.test.mjs tests/eve-next-work.test.mjs tests/eve-revenue-cloud.test.mjs` で入力、設計書、同じ仕様の引き継ぎ、外部への送信確認、異なるサイトからのリクエストや重複実行の拒否、端末モデルの選択と失敗時の挙動を確かめる。

2026-12-25、main直接反映 `03b3c710236`。開発中の `npm run verify` は一時領域の整理後に再実行して通過。Agentモードに絞った最終版で上記29件、対象のoxlint、`private:check`、`project:check`、`repository:check`、`timeline:check`、`design:check`、`typecheck`、`lint:product` を再確認。Chromeでデスクトップからの起動を確認。Chromiumの390pxと1280pxで、Qwenによる設計・修正後のコピーとMarkdownの一致・JSONの届け先を確認した。横のはみ出しと44px未満の操作箇所は0件。初期の試験で待機の条件が逆転し、指示を修正後の2回では条件を保持した。モデルの出力は引き続き要確認。

送信確認画面は構文を検査し、Codexの送信と回答は模擬接続で検証した。本人の利用枠を使う外部への実送信とAgentの稼働は行っていない。Macの配布物のみ変更し、公開サイトと本番DBは更新していない。
