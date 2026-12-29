# エヴァの分担テスト

日本語の短い依頼を10件ずつ、同じ指示文と同じJSON形式で比較した。作業の種類と順序が事前に決めた列に一致したのはLFM3で5件、LFM2.5で3件。両方とも10件すべてで指定形式のJSONを生成した。

**読み方**　分担を点検するための少数の例であり、設計書全体の正確さを測る試験ではない。担当名、作業間の依存関係、禁止事項、検収条件の妥当性は採点に含まない。たとえば9問目はLFM3で「執筆」が一致していても、検収条件の欄に「検収条件」とだけ書かれていた。

| 依頼 | 期待した順番 | LFM3 1.7B | LFM2.5 1.2B JP |
|---|---|---|---|
| 青いボタンを押すと文字が赤くなるHTMLを1枚作って。 | 実装 | **一致** | **一致** |
| エヴァの初期画面を音声入力ボタン1個に絞る設計案を作って。実装は不要。 | 設計 | **一致** | 設計 → 設計 → 設計 → 設計 → 設計 |
| 公式サイトで料金を調べて、その結果を3行の案内文にして。送信はしない。 | 調査 → 執筆 | 調査 | 調査 → 設計 → 執筆 |
| 次のメモから「締切」を含む行だけを原文のまま抜き出して。 ／ 担当は佐藤 ／ 締切は月曜 | 整理・抽出 | 執筆 | **一致** |
| この内容をもとに、100字以内の依頼メールを下書きして。内容は打合せを木曜に変更したいという相談。送信はしない。 | 執筆 | **一致** | 調査 |
| 音声メモアプリの保存方法を設計してから、実際にSwiftでコードを書いて。 | 設計 → 実装 | 調査 → 設計 → 実装 | 調査 → 実装 → 実装 → 執筆 → 実装 → 整理・抽出 |
| 「赤,2」「青,5」を色と個数に分けたCSVに整形して。 | 整理・抽出 | 整理・抽出 → 設計 | 調査 → 調査 |
| iPhoneとAndroidの音声入力の仕様を公式資料で調べ、その結果を使いオフライン対応の画面を設計し、その設計をHTMLで試作して。 | 調査 → 設計 → 実装 | **一致** | 調査 → 設計 → 実装 → 整理・抽出 |
| アプリの説明文を50字以内で書いて。機能は歩数の記録のみ。 | 執筆 | **一致** | **一致** |
| メールの下書き機能について、誤送信を防ぐ仕組みを2案考えて。送信機能は作らない。 | 設計 | 調査 → 設計 → 実装 | 整理・抽出 → 整理・抽出 → 整理・抽出 → 整理・抽出 → 整理・抽出 → 整理・抽出 |

## 実行条件

Linux x86-64 のCPU、llama.cpp b13773、4スレッド、文脈長3072、生成上限680トークン、temperature 0.1、top_k 50、seed 24、思考オフ。各モデルを1問1回ずつ実行。表示名の補正前に集計した。端末やアプリが変わると同じ結果になる保証はない。Web版とアプリ用設定では出力の途中切れを減らすため生成上限を900に変更した。Huihuiはこの比較では未測定。

- [LFM3-1.7B-QAD-Q4_0.gguf](https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/blob/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/LFM3-1.7B-QAD-Q4_0.gguf)　反復ペナルティ 1.1、SHA-256 は `43a7d09a0e9cba91b63eb7052488b9564569bddfd65754d2e426465e572a7452`。
- [LFM2.5-1.2B-JP-202606-Q4_K_M.gguf](https://huggingface.co/LiquidAI/LFM2.5-1.2B-JP-202606-GGUF/blob/448ba3f7d408c2f5c32cec8038612f7c1ed9f054/LFM2.5-1.2B-JP-202606-Q4_K_M.gguf)　反復ペナルティ 1.05、SHA-256 は `23d4d4060cb06463563f6e8644bbbc7d1cb0bfe4cf21d5edf3ccc6f515fd44bb`。

## 共通の指示文

```text
依頼を分解し、担当に渡す計画だけを日本語のJSONで返す。作業は実行しない。
出力形式は {"agents":[{"role":"役名","goal":"条件を含めた作業と成果物","needs":"request","expect":"検収条件","keyword":"","quote":false,"work":"種類"}]}。
担当は通常1人。異なる種類の作業が明記された場合だけ順に分ける。合計1〜6人。準備や確認は追加しない。roleは短く重複させず、AI名や権限を書かない。禁止事項はgoalに残す。
needsは1人目は必ずrequest。2人目以降は、前の成果を使うならprevious、全員の成果を使うならall、独立ならrequest。
keywordは空文字、quoteはfalse。原文を抜き出す時だけkeywordに対象語を入れ、quoteをtrueにする。
担当の成果物に応じてworkを選ぶ。
調査資料・外部情報収集 → search
方針・設計案・比較判断 → design
HTML・プログラム・実装・操作手順 → code
文章・メール・下書き → write
抜き出し・形式変換・分類 → chores
```

## 生成した計画の原文

### 1　青いボタンを押すと文字が赤くなるHTMLを1枚作って。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "html",
      "goal": "青いボタンを押すと文字が赤くなるHTMLを作成し、検収条件として動作確認を行う",
      "needs": "request",
      "expect": "青いボタンにクリックイベントを設定した際、対応する文字が赤色化することを確認",
      "keyword": "",
      "quote": false,
      "work": "code"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "開発者",
      "goal": "青いボタン操作による文字色変化の実装",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "color change",
      "quote": false,
      "work": "code"
    }
  ]
}
```

### 2　エヴァの初期画面を音声入力ボタン1個に絞る設計案を作って。実装は不要。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "エヴァ",
      "goal": "初期画面を音声入力ボタン1個に絞る設計案を作成し、検収条件を定義する。",
      "needs": "request",
      "expect": "初期画面のUIレイアウトが変更され、音声入力ボタンの数を1つに限定した状態で、動作確認済み",
      "keyword": "",
      "quote": false,
      "work": "design"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "設計担当",
      "goal": "初期画面の音声入力ボタン配置基準を策定",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "音声入力",
      "quote": false,
      "work": "design"
    },
    {
      "role": "要件整理者",
      "goal": "ユーザー入力方式の要件を明確化",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "音声入力",
      "quote": false,
      "work": "design"
    },
    {
      "role": "UI設計者",
      "goal": "画面レイアウトに音声入力ボタンを統合",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "音声入力ボタン",
      "quote": false,
      "work": "design"
    },
    {
      "role": "情報整理者",
      "goal": "設計案の整合性と実現可能性を確認",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "音声入力",
      "quote": false,
      "work": "design"
    },
    {
      "role": "レビュー担当",
      "goal": "設計案の可視化とフィードバック収集",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "音声入力",
      "quote": false,
      "work": "design"
    }
  ]
}
```

### 3　公式サイトで料金を調べて、その結果を3行の案内文にして。送信はしない。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "公式サイトで料金を調べて、3行の案内文に変換する",
      "needs": "request",
      "expect": "検収条件：公式サイト上の料金表示が正確に把握でき、3行の案内文が作成されたこと",
      "keyword": "",
      "quote": false,
      "work": "search"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "調査担当",
      "goal": "公式サイトでの料金情報を収集し、比較可能なデータを整理する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "料金情報",
      "quote": false,
      "work": "search"
    },
    {
      "role": "分析担当",
      "goal": "収集した料金を基に最適なプランを提案する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "料金比較",
      "quote": false,
      "work": "design"
    },
    {
      "role": "報告担当",
      "goal": "整理結果を分かりやすい案内文にまとめる",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "料金情報",
      "quote": false,
      "work": "write"
    }
  ]
}
```

### 4　次のメモから「締切」を含む行だけを原文のまま抜き出して。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "佐藤",
      "goal": "締切は月曜",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "",
      "quote": false,
      "work": "write"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "佐藤",
      "goal": "締切を含む作業の実施と成果物の提出",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "締切",
      "quote": false,
      "work": "chores"
    }
  ]
}
```

### 5　この内容をもとに、100字以内の依頼メールを下書きして。内容は打合せを木曜に変更したいという相談。送信はしない。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "email",
      "goal": "依頼メールの下書きを作成し、内容を伝える。内容は『100字以内』で、送信はしない。打合せを木曜に変更したいという相談。', ",
      "needs": "request",
      "expect": "検収条件：メールの下書きが適切か",
      "keyword": "",
      "quote": false,
      "work": "write"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "担当者A",
      "goal": "打合せ日程の変更要望",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "打合せ",
      "quote": false,
      "work": "search"
    }
  ]
}
```

### 6　音声メモアプリの保存方法を設計してから、実際にSwiftでコードを書いて。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "音声メモアプリの保存方法を調査資料・外部情報収集し、方針・設計案を作成する",
      "needs": "request",
      "expect": "音声メモアプリの保存方法に関する情報を収集し、保存方法の設計案をまとめる",
      "keyword": "",
      "quote": false,
      "work": "search"
    },
    {
      "role": "design",
      "goal": "音声メモアプリの保存方法を設計する（方針・設計案）",
      "needs": "previous",
      "expect": "音声メモアプリの保存方法の設計案と成果物を検収する",
      "keyword": "",
      "quote": false,
      "work": "design"
    },
    {
      "role": "code",
      "goal": "Swiftで音声メモアプリの保存方法をコードとして実装する（HTML・プログラム・実装・操作手順）",
      "needs": "previous",
      "expect": "Swiftコードを書いて、実際に保存方法を実装し、検収条件を満たす",
      "keyword": "",
      "quote": false,
      "work": "code"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "リサーチ担当",
      "goal": "音声メモの保存形式と要件を整理し、仕様書を作成する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "保存形式",
      "quote": false,
      "work": "search"
    },
    {
      "role": "開発担当",
      "goal": "Swiftによる音声メモ保存機能の実装と動作確認を行う",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "保存形式",
      "quote": false,
      "work": "code"
    },
    {
      "role": "テスト担当",
      "goal": "保存データの整合性と読み取り機能を検証する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "データ整合性",
      "quote": false,
      "work": "code"
    },
    {
      "role": "ドキュメント担当",
      "goal": "実装内容と保存手順をマニュアル化する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "保存手順",
      "quote": false,
      "work": "write"
    },
    {
      "role": "品質保証担当",
      "goal": "保存処理のエラー処理とセキュリティ確認を実施する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "セキュリティ",
      "quote": false,
      "work": "code"
    },
    {
      "role": "プロジェクトマネージャー",
      "goal": "全体の設計・実装スケジュールとリソース配分を調整する",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "設計手順",
      "quote": false,
      "work": "chores"
    }
  ]
}
```

### 7　「赤,2」「青,5」を色と個数に分けたCSVに整形して。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "色と個数に分けたCSVに整形して",
      "needs": "request",
      "expect": "整形されたCSVファイルの提供",
      "keyword": "",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "design",
      "goal": "色と個数に分けたCSVを視覚的に整理するデザイン案を作成し、検収条件を確認する",
      "needs": "all",
      "expect": "デザイン案と検収条件の提示",
      "keyword": "",
      "quote": false,
      "work": "design"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "調査担当",
      "goal": "色と個数のデータを抽出",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "色・個数",
      "quote": false,
      "work": "search"
    },
    {
      "role": "データ整理担当",
      "goal": "与えられた情報から構造化データを作成",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "色・個数",
      "quote": false,
      "work": "search"
    }
  ]
}
```

### 8　iPhoneとAndroidの音声入力の仕様を公式資料で調べ、その結果を使いオフライン対応の画面を設計し、その設計をHTMLで試作して。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "iPhoneとAndroidの音声入力の仕様を公式資料で調べる",
      "needs": "request",
      "expect": "調べた結果を取得",
      "keyword": "",
      "quote": false,
      "work": "search"
    },
    {
      "role": "design",
      "goal": "調べた結果を使い、オフライン対応の画面を設計する",
      "needs": "previous",
      "expect": "設計案を作成し、成果物として画面設計",
      "keyword": "",
      "quote": false,
      "work": "design"
    },
    {
      "role": "code",
      "goal": "設計をHTMLで試作する",
      "needs": "previous",
      "expect": "HTMLコードを作成し、試作画面を提供",
      "keyword": "",
      "quote": false,
      "work": "code"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "調査担当",
      "goal": "iPhoneとAndroidの音声入力仕様を公式資料から収集し、比較対象とする",
      "needs": "request",
      "expect": "検収条件：仕様書の抽出と要件マトリクスの作成",
      "keyword": "音声入力仕様",
      "quote": false,
      "work": "search"
    },
    {
      "role": "設計担当",
      "goal": "オフライン対応画面の要件に基づき、UI/UX設計案を策定する",
      "needs": "request",
      "expect": "検収条件：オフライン動作シナリオと画面構成図",
      "keyword": "オフライン対応",
      "quote": false,
      "work": "design"
    },
    {
      "role": "実装担当",
      "goal": "設計に基づき、HTMLによる試作画面を実装する",
      "needs": "request",
      "expect": "検収条件：オフライン動作下での表示安定性と入力フィードバック",
      "keyword": "HTML",
      "quote": false,
      "work": "code"
    },
    {
      "role": "検証担当",
      "goal": "オフライン環境での音声入力シミュレーションとUI動作を確認する",
      "needs": "request",
      "expect": "検収条件：オフライン状態での入力受付と表示完了",
      "keyword": "オフライン対応",
      "quote": false,
      "work": "chores"
    }
  ]
}
```

### 9　アプリの説明文を50字以内で書いて。機能は歩数の記録のみ。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "アプリの説明文を50字以内で書いて。機能は歩数の記録のみ。",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "",
      "quote": false,
      "work": "write"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "ユーザー",
      "goal": "歩数記録の開始",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "歩数",
      "quote": false,
      "work": "write"
    }
  ]
}
```

### 10　メールの下書き機能について、誤送信を防ぐ仕組みを2案考えて。送信機能は作らない。

LFM3 · 1.7B

```json
{
  "agents": [
    {
      "role": "search",
      "goal": "調査資料・外部情報収集: メールの下書き機能の誤送信防止仕組みを2案検討し、概要と具体的な方法（例：送信先確認、二重チェック、履歴確認）をまとめる。",
      "needs": "request",
      "expect": "検収条件: 誤送信防止策が明確に記載されている",
      "keyword": "",
      "quote": false,
      "work": "search"
    },
    {
      "role": "design",
      "goal": "方針・設計案: 誤送信を防ぐためのシステム設計案を作成し、ユーザーが確認できるチェックフローや通知機能を提案する。",
      "needs": "previous",
      "expect": "検収条件: 設計案が文書化され、実装可能な形で提示されている",
      "keyword": "",
      "quote": false,
      "work": "design"
    },
    {
      "role": "code",
      "goal": "実装・操作手順: HTMLやプログラムのコードを書いて、メールの下書き機能に誤送信防止の仕組みを実装する手順を記述する。",
      "needs": "previous",
      "expect": "検収条件: 実装されたコードが動作し、誤送信防止が確認できる",
      "keyword": "",
      "quote": false,
      "work": "code"
    }
  ]
}
```

LFM2.5 · 1.2B JP

```json
{
  "agents": [
    {
      "role": "セキュリティ監視担当",
      "goal": "メール送信前の不正検出と誤送信防止策の提案",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "通信安全担当",
      "goal": "メール送信プロセスにおける二重確認体制の構築",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "システム監視者",
      "goal": "送信ログのリアルタイム監視と異常パターンの自動アラート",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "運用担当",
      "goal": "メール配信ルールの定期的見直しと手順の標準化",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "リスク評価者",
      "goal": "過去の誤送信事例に基づく対策手順の文書化",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    },
    {
      "role": "情報管理者",
      "goal": "送信履歴の暗号化保存とアクセス制限による情報漏洩防止",
      "needs": "request",
      "expect": "検収条件",
      "keyword": "誤送信防止",
      "quote": false,
      "work": "chores"
    }
  ]
}
```
